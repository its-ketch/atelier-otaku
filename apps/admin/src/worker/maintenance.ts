import { currentPointerSchema } from '@atelier/shared';
import type { AppEnv } from './env.ts';

export const BACKUP_PREFIX = 'backups/d1/';
export const BACKUP_RETENTION_DAYS = 30;
export const SNAPSHOT_PREFIX = 'snapshots/';
export const SNAPSHOT_RETENTION_COUNT = 20;

const BACKUP_TABLES = [
  'categories',
  'products',
  'product_images',
  'content_images',
  'site_content',
  'commission_requests',
  'audit_log',
  'publish_events',
] as const;

export interface MaintenanceResult {
  backupKey: string;
  backupsDeleted: number;
  snapshotsDeleted: number;
  backupTables: Record<string, number>;
}

function uploadedMs(object: { uploaded?: Date }): number {
  const value = object.uploaded instanceof Date ? object.uploaded.getTime() : Number.NaN;
  return Number.isFinite(value) ? value : Date.now();
}

async function listAllObjects(
  bucket: R2Bucket,
  prefix: string,
): Promise<Array<{ key: string; uploaded?: Date }>> {
  const objects: Array<{ key: string; uploaded?: Date }> = [];
  let cursor: string | undefined;
  while (true) {
    const listed = await bucket.list({ prefix, cursor, limit: 1000 });
    for (const object of listed.objects) {
      objects.push({ key: object.key, uploaded: object.uploaded });
    }
    if (!listed.truncated || !listed.cursor) break;
    cursor = listed.cursor;
  }
  return objects;
}

async function deleteKeys(bucket: R2Bucket, keys: readonly string[]): Promise<number> {
  let deleted = 0;
  for (let index = 0; index < keys.length; index += 100) {
    const batch = keys.slice(index, index + 100);
    if (batch.length === 0) continue;
    await bucket.delete(batch);
    deleted += batch.length;
  }
  return deleted;
}

async function exportDatabase(db: D1Database, exportedAt: string) {
  const tables: Record<string, unknown[]> = {};
  for (const table of BACKUP_TABLES) {
    const { results } = await db.prepare(`SELECT * FROM ${table}`).all<Record<string, unknown>>();
    tables[table] = results;
  }
  return {
    schemaVersion: 1,
    kind: 'atelier-otaku-d1-backup',
    exportedAt,
    tables,
  };
}

async function pruneBackups(bucket: R2Bucket, nowMs: number): Promise<{ deleted: number }> {
  const cutoff = nowMs - BACKUP_RETENTION_DAYS * 24 * 60 * 60 * 1000;
  const backups = await listAllObjects(bucket, BACKUP_PREFIX);
  const expired = backups
    .filter((object) => uploadedMs(object) < cutoff)
    .map((object) => object.key);
  return { deleted: await deleteKeys(bucket, expired) };
}

async function pruneSnapshots(bucket: R2Bucket): Promise<{ deleted: number }> {
  const snapshots = await listAllObjects(bucket, SNAPSHOT_PREFIX);
  if (snapshots.length === 0) return { deleted: 0 };
  let currentSnapshotKey: string | null = null;
  try {
    const pointerObject = await bucket.get('current.json');
    if (pointerObject) {
      const parsed = currentPointerSchema.safeParse(await pointerObject.json());
      if (parsed.success) currentSnapshotKey = parsed.data.snapshotKey;
    }
  } catch {
    currentSnapshotKey = null;
  }
  const keep = new Set(
    [...snapshots]
      .sort((a, b) => uploadedMs(b) - uploadedMs(a) || b.key.localeCompare(a.key))
      .slice(0, SNAPSHOT_RETENTION_COUNT)
      .map((object) => object.key),
  );
  if (currentSnapshotKey && snapshots.some((object) => object.key === currentSnapshotKey)) {
    keep.add(currentSnapshotKey);
  }
  const expired = snapshots.filter((object) => !keep.has(object.key)).map((object) => object.key);
  return { deleted: await deleteKeys(bucket, expired) };
}

export async function runMaintenance(
  env: Pick<AppEnv, 'DB' | 'MEDIA_PRIVATE' | 'MEDIA_PUBLIC'>,
  nowMs = Date.now(),
): Promise<MaintenanceResult> {
  const exportedAt = new Date(nowMs).toISOString();
  const backup = await exportDatabase(env.DB, exportedAt);
  const backupKey = `${BACKUP_PREFIX}${exportedAt.replace(/[:.]/g, '-')}.json`;
  await env.MEDIA_PRIVATE.put(backupKey, JSON.stringify(backup), {
    httpMetadata: {
      contentType: 'application/json; charset=utf-8',
      cacheControl: 'private, no-store',
    },
  });
  const backupPrune = await pruneBackups(env.MEDIA_PRIVATE, nowMs);
  const snapshotPrune = await pruneSnapshots(env.MEDIA_PUBLIC);
  const backupTables = Object.fromEntries(
    Object.entries(backup.tables).map(([table, rows]) => [table, rows.length]),
  );
  return {
    backupKey,
    backupsDeleted: backupPrune.deleted,
    snapshotsDeleted: snapshotPrune.deleted,
    backupTables,
  };
}
