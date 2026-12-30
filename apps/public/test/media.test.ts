import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { PublicEnv } from '../src/worker/env.ts';
import app, { isPublicMediaKey } from '../src/worker/index.ts';

const PRODUCT_KEY =
  'products/c1000001-0000-4000-8000-000000000001/d1000001-0000-4000-8000-000000000001/480.jpg';
const CONTENT_KEY = 'content/e1000001-0000-4000-8000-000000000001/480.webp';

function fakeEnv(objects: Map<string, { bytes: Uint8Array; contentType: string }>): PublicEnv {
  return {
    DB: {} as D1Database,
    MEDIA_PRIVATE: {} as R2Bucket,
    MEDIA_PUBLIC: {
      async get(key: string) {
        const entry = objects.get(key);
        if (!entry) return null;
        return {
          body: new Blob([entry.bytes]).stream(),
          httpEtag: `"${key.length}"`,
          httpMetadata: {
            contentType: entry.contentType,
            cacheControl: 'public, max-age=31536000, immutable',
          },
          writeHttpMetadata(headers: Headers) {
            headers.set('Content-Type', entry.contentType);
            headers.set('Cache-Control', 'public, max-age=31536000, immutable');
          },
        };
      },
    } as unknown as R2Bucket,
  };
}

test('public media key allowlist accepts only product/content image variants', () => {
  assert.equal(isPublicMediaKey(PRODUCT_KEY), true);
  assert.equal(isPublicMediaKey(CONTENT_KEY), true);
  for (const bad of [
    'snapshots/abc.json',
    'current.json',
    'backups/d1/export.json',
    'dev-outbox/request.json',
    'products/../current.json',
    'products/not-a-uuid/not-a-uuid/480.jpg',
    'content/e1000001-0000-4000-8000-000000000001/480.svg',
    'products/c1000001-0000-4000-8000-000000000001/d1000001-0000-4000-8000-000000000001/480.jpg/extra',
    '',
  ]) {
    assert.equal(isPublicMediaKey(bad), false, bad);
  }
});

test('preview media route serves allowlisted public objects with safe headers', async () => {
  const bytes = Uint8Array.from([1, 2, 3]);
  const env = fakeEnv(new Map([[PRODUCT_KEY, { bytes, contentType: 'image/jpeg' }]]));

  const response = await app.fetch(
    new Request(`https://atelier-public-web-preview.yamatcg.workers.dev/media/${PRODUCT_KEY}`),
    env,
  );
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('content-type'), 'image/jpeg');
  assert.equal(response.headers.get('cache-control'), 'public, max-age=31536000, immutable');
  assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(response.headers.get('x-robots-tag'), 'noindex, nofollow');
  assert.deepEqual([...new Uint8Array(await response.arrayBuffer())], [1, 2, 3]);

  const rejected = await app.fetch(
    new Request('https://atelier-public-web-preview.yamatcg.workers.dev/media/snapshots/abc.json'),
    env,
  );
  assert.equal(rejected.status, 404);

  const missing = await app.fetch(
    new Request(`https://atelier-public-web-preview.yamatcg.workers.dev/media/${CONTENT_KEY}`),
    env,
  );
  assert.equal(missing.status, 404);

  const withoutBucket = await app.fetch(
    new Request(`https://atelier-public-web-preview.yamatcg.workers.dev/media/${PRODUCT_KEY}`),
    { DB: {} as D1Database, MEDIA_PRIVATE: {} as R2Bucket },
  );
  assert.equal(withoutBucket.status, 404);
});
