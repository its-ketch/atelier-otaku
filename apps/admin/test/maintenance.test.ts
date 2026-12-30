import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { AppEnv } from '../src/worker/env.ts';
import { runMaintenance } from '../src/worker/maintenance.ts';

interface FakeObject {
  key: string;
  bytes: Uint8Array;
  uploaded: Date;
}

class FakeBucket {
  readonly objects = new Map<string, FakeObject>();

  seed(key: string, uploaded: Date, content = '{}'): void {
    this.objects.set(key, {
      key,
      bytes: new TextEncoder().encode(content),
      uploaded,
    });
  }

  async list(options: { prefix?: string; cursor?: string; limit?: number } = {}) {
    const prefix = options.prefix ?? '';
    const matching = [...this.objects.values()]
      .filter((object) => object.key.startsWith(prefix))
      .sort((a, b) => a.key.localeCompare(b.key));
    const start = options.cursor ? Number(options.cursor) : 0;
    const limit = options.limit ?? 1000;
    const page = matching.slice(start, start + limit);
    const truncated = start + limit < matching.length;
    return {
      objects: page,
      truncated,
      cursor: truncated ? String(start + limit) : undefined,
    };
  }

  async get(key: string) {
    const object = this.objects.get(key);
    if (!object) return null;
    return {
      ...object,
      async json() {
        return JSON.parse(new TextDecoder().decode(object.bytes));
      },
    };
  }

  async put(key: string, value: string | Uint8Array, options?: unknown) {
    void options;
    this.seed(key, new Date(), typeof value === 'string' ? value : '');
    if (value instanceof Uint8Array) {
      const object = this.objects.get(key);
      if (object) object.bytes = new Uint8Array(value);
    }
    return {};
  }

  async delete(keys: string | string[]) {
    for (const key of Array.isArray(keys) ? keys : [keys]) this.objects.delete(key);
    return {};
  }
}

function createFakeDb() {
  const tables: Record<string, unknown[]> = {
    categories: [{ id: 'cat-1', name: 'Pendientes' }],
    products: [{ id: 'prod-1' }, { id: 'prod-2' }],
    product_images: [{ id: 'img-1' }],
    content_images: [{ id: 'content-img-1' }],
    site_content: [{ key: 'hero', value_json: '{}' }],
    commission_requests: [{ id: 'commission-1' }],
    audit_log: [{ id: 'audit-1' }, { id: 'audit-2' }, { id: 'audit-3' }],
    publish_events: [{ id: 'event-1' }],
  };
  return {
    prepare(sql: string) {
      const match = /^SELECT \* FROM ([a-z_]+)$/.exec(sql);
      if (!match) throw new Error(`Unexpected SQL in maintenance test: ${sql}`);
      const table = match[1] ?? '';
      return {
        async all() {
          return { results: tables[table] ?? [] };
        },
      };
    },
  };
}

test('maintenance writes a D1 backup, prunes old backups and preserves current snapshots', async () => {
  const nowMs = Date.parse('2026-12-26T03:00:00.000Z');
  const day = 24 * 60 * 60 * 1000;
  const privateBucket = new FakeBucket();
  const publicBucket = new FakeBucket();
  privateBucket.seed('backups/d1/old.json', new Date(nowMs - 31 * day), '{"old":true}');
  privateBucket.seed('backups/d1/recent.json', new Date(nowMs - 2 * day), '{"recent":true}');
  for (let index = 0; index < 22; index += 1) {
    const key = `snapshots/snap-${String(index).padStart(2, '0')}.json`;
    publicBucket.seed(key, new Date(nowMs - (22 - index) * 60 * 1000));
  }
  publicBucket.seed(
    'current.json',
    new Date(nowMs),
    JSON.stringify({
      revision: 'a'.repeat(64),
      snapshotKey: 'snapshots/snap-00.json',
      publishedAt: '2026-12-01T00:00:00.000Z',
    }),
  );

  const env = {
    DB: createFakeDb(),
    MEDIA_PRIVATE: privateBucket,
    MEDIA_PUBLIC: publicBucket,
  } as unknown as Pick<AppEnv, 'DB' | 'MEDIA_PRIVATE' | 'MEDIA_PUBLIC'>;

  const result = await runMaintenance(env, nowMs);
  assert.match(result.backupKey, /^backups\/d1\/2026-12-26T03-00-00-000Z\.json$/);
  assert.equal(result.backupsDeleted, 1);
  assert.equal(result.snapshotsDeleted, 1);
  assert.deepEqual(result.backupTables, {
    categories: 1,
    products: 2,
    product_images: 1,
    content_images: 1,
    site_content: 1,
    commission_requests: 1,
    audit_log: 3,
    publish_events: 1,
  });

  assert.equal(privateBucket.objects.has('backups/d1/old.json'), false);
  assert.equal(privateBucket.objects.has('backups/d1/recent.json'), true);
  const backup = privateBucket.objects.get(result.backupKey);
  assert.ok(backup);
  const parsed = JSON.parse(new TextDecoder().decode(backup.bytes)) as {
    kind: string;
    tables: Record<string, unknown[]>;
  };
  assert.equal(parsed.kind, 'atelier-otaku-d1-backup');
  assert.equal(parsed.tables.products?.length, 2);
  assert.equal('commission_rate_limits' in parsed.tables, false);

  assert.equal(publicBucket.objects.has('snapshots/snap-00.json'), true);
  assert.equal(publicBucket.objects.has('snapshots/snap-01.json'), false);
  assert.equal(publicBucket.objects.has('snapshots/snap-02.json'), true);
  assert.equal(publicBucket.objects.has('snapshots/snap-21.json'), true);
  assert.equal(publicBucket.objects.has('current.json'), true);
});
