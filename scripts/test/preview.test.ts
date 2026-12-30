import assert from 'node:assert/strict';
import { test } from 'node:test';
import { validatePreviewConfig } from '../lib/preview.mjs';
import { buildPreviewSeedSql, collectRequiredMediaKeys } from '../lib/preview-sync.mjs';

const VALID_D1 = '11111111-1111-4111-8111-111111111111';

function config(overrides: Record<string, unknown> = {}) {
  const { admin, ...rest } = overrides;
  return {
    workersDevSubdomain: 'yamatcg',
    admin: {
      d1DatabaseId: VALID_D1,
      adminEmails: 'owner@example.com',
      accessTeamDomain: 'https://demo.cloudflareaccess.com',
      accessAud: 'aud-tag',
      ...((admin as Record<string, unknown> | undefined) ?? {}),
    },
    publicR2DevUrl: `https://pub-${'a'.repeat(32)}.r2.dev`,
    ...rest,
  };
}

test('preview config validation rejects placeholders and unsafe values', () => {
  assert.throws(() => validatePreviewConfig(config({ workersDevSubdomain: 'bad host' })));
  assert.throws(() =>
    validatePreviewConfig(
      config({ admin: { d1DatabaseId: 'REPLACE_WITH_PREVIEW_D1_DATABASE_ID' } }),
    ),
  );
  assert.throws(() =>
    validatePreviewConfig(
      config({ admin: { accessTeamDomain: 'http://demo.cloudflareaccess.com' } }),
    ),
  );
  assert.throws(() =>
    validatePreviewConfig(config({ publicR2DevUrl: 'https://example.com' }), {
      requireR2DevUrl: true,
    }),
  );
  assert.throws(() =>
    validatePreviewConfig(
      config({ admin: { adminEmails: '', accessTeamDomain: '', accessAud: '' } }),
      { requireAccess: true },
    ),
  );
});

test('preview config allows initial deploy without Access and normalises r2.dev URL', () => {
  const initial = validatePreviewConfig(
    config({ admin: { adminEmails: '', accessTeamDomain: '', accessAud: '' } }),
  );
  assert.equal(initial.admin.adminEmails, '');
  assert.equal(initial.admin.accessTeamDomain, '');
  const valid = validatePreviewConfig(
    config({ publicR2DevUrl: `https://pub-${'a'.repeat(32)}.r2.dev/` }),
    { requireAccess: true, requireR2DevUrl: true },
  );
  assert.equal(valid.publicR2DevUrl, `https://pub-${'a'.repeat(32)}.r2.dev`);
  assert.equal(valid.admin.d1DatabaseId, VALID_D1);
});

test('preview seed SQL clears preview tables and escapes local values', () => {
  const sql = buildPreviewSeedSql({
    categories: [
      {
        id: 'cat-1',
        slug: 'pendientes',
        name: "Pendientes d'atelier",
        position: 0,
        created_at: '2026-12-01T10:00:00.000Z',
        updated_at: '2026-12-01T10:00:00.000Z',
      },
    ],
    products: [],
    productImages: [],
    contentImages: [],
    siteContent: [{ key: 'hero', value_json: '{"title":"Hola"}', updated_at: '2026-12-01' }],
  });
  assert.match(sql, /DELETE FROM commission_requests;/);
  assert.match(sql, /DELETE FROM product_images;/);
  assert.match(sql, /INSERT INTO categories .*Pendientes d''atelier/);
  assert.match(sql, /INSERT INTO site_content .*hero/);
  assert.doesNotMatch(sql, /INSERT INTO commission_requests/);
});

test('preview media keys include every referenced variant and reject bad rows', () => {
  const keys = collectRequiredMediaKeys(
    [
      {
        id: 'img-1',
        base_key: 'products/p/i/image-1',
        format: 'webp',
        variant_widths_json: '[480,960]',
      },
    ],
    [{ id: 'img-2', base_key: 'content/image-2', format: 'jpeg', variant_widths_json: '[640]' }],
  );
  assert.deepEqual(keys, [
    'content/image-2/640.jpg',
    'products/p/i/image-1/480.webp',
    'products/p/i/image-1/960.webp',
  ]);
  assert.throws(() =>
    collectRequiredMediaKeys(
      [{ id: 'bad', base_key: 'products/p/i/x', format: 'webp', variant_widths_json: '[]' }],
      [],
    ),
  );
  assert.throws(() =>
    collectRequiredMediaKeys(
      [{ id: 'bad', base_key: 'products/p/i/x', format: 'webp', variant_widths_json: '{' }],
      [],
    ),
  );
});
