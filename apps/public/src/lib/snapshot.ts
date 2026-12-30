import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import {
  type BuildManifest,
  buildManifestSchema,
  currentPointerSchema,
  parseAndVerifySnapshot,
  type SiteSnapshot,
} from '@atelier/shared';

const LOCAL_ADMIN_SNAPSHOT_URL = 'http://127.0.0.1:8787/dev/snapshot';

interface LoadedSnapshot {
  snapshot: SiteSnapshot;
  snapshotKey: string;
  publishedAt: string;
}

function findFixtureSnapshotPath(): string | null {
  if (process.env.FIXTURE_SNAPSHOT_PATH) return process.env.FIXTURE_SNAPSHOT_PATH;
  let directory = process.cwd();
  for (let depth = 0; depth < 8; depth += 1) {
    const candidate = join(directory, 'data', 'fixtures', 'snapshot.json');
    if (existsSync(candidate)) return candidate;
    const parent = dirname(directory);
    if (parent === directory) break;
    directory = parent;
  }
  return null;
}

async function loadFixtureSnapshot(): Promise<LoadedSnapshot> {
  const fixturePath = findFixtureSnapshotPath();
  if (!fixturePath) {
    throw new Error(
      'No se encontró data/fixtures/snapshot.json. Configura PUBLIC_SNAPSHOT_URL o SNAPSHOT_POINTER_URL.',
    );
  }
  const raw = await readFile(fixturePath, 'utf8');
  const snapshot = await parseAndVerifySnapshot(JSON.parse(raw));
  return { snapshot, snapshotKey: 'fixture', publishedAt: snapshot.publishedAt };
}

async function loadFromPointerUrl(pointerUrl: string): Promise<LoadedSnapshot> {
  const separator = pointerUrl.includes('?') ? '&' : '?';
  const pointerResponse = await fetch(`${pointerUrl}${separator}t=${Date.now()}`, {
    headers: { 'Cache-Control': 'no-cache' },
  });
  if (!pointerResponse.ok) {
    throw new Error(`No se pudo leer current.json (${pointerResponse.status})`);
  }
  const pointer = currentPointerSchema.parse(await pointerResponse.json());
  const snapshotUrl = new URL(pointer.snapshotKey, `${pointerUrl.replace(/\/[^/]*$/, '')}/`);
  const snapshotResponse = await fetch(`${snapshotUrl.href}?t=${Date.now()}`, {
    headers: { 'Cache-Control': 'no-cache' },
  });
  if (!snapshotResponse.ok) {
    throw new Error(`No se pudo leer el snapshot ${pointer.snapshotKey}`);
  }
  const snapshot = await parseAndVerifySnapshot(await snapshotResponse.json());
  if (snapshot.revision !== pointer.revision) {
    throw new Error('El snapshot no coincide con la revisión de current.json');
  }
  if (snapshot.publishedAt !== pointer.publishedAt) {
    throw new Error('El snapshot no coincide con la fecha publicada en current.json');
  }
  return { snapshot, snapshotKey: pointer.snapshotKey, publishedAt: pointer.publishedAt };
}

async function loadDirectSnapshot(url: string): Promise<LoadedSnapshot> {
  const response = await fetch(url, { headers: { 'Cache-Control': 'no-cache' } });
  if (!response.ok) {
    throw new Error(`No se pudo leer el snapshot (${response.status})`);
  }
  const snapshot = await parseAndVerifySnapshot(await response.json());
  return { snapshot, snapshotKey: 'direct', publishedAt: snapshot.publishedAt };
}

let productionSnapshotPromise: Promise<LoadedSnapshot> | null = null;

async function loadBuildSnapshot(): Promise<LoadedSnapshot> {
  const directUrl = process.env.PUBLIC_SNAPSHOT_URL;
  if (directUrl) {
    return loadDirectSnapshot(directUrl);
  }

  const pointerUrl = process.env.SNAPSHOT_POINTER_URL;
  if (pointerUrl) {
    return loadFromPointerUrl(pointerUrl);
  }

  console.warn(
    '[public] Build local sin SNAPSHOT_POINTER_URL: usando data/fixtures/snapshot.json.',
  );
  return loadFixtureSnapshot();
}

async function loadDevelopmentSnapshot(): Promise<LoadedSnapshot> {
  try {
    const response = await fetch(LOCAL_ADMIN_SNAPSHOT_URL, {
      headers: { 'Cache-Control': 'no-store' },
    });
    if (response.ok) {
      const snapshot = await parseAndVerifySnapshot(await response.json());
      return { snapshot, snapshotKey: 'dev', publishedAt: snapshot.publishedAt };
    }
  } catch {
    // Fall through to the committed fixture snapshot for standalone style-lab reviews.
  }
  console.warn(
    '[public] No se pudo leer el snapshot local del admin; usando data/fixtures/snapshot.json.',
  );
  return loadFixtureSnapshot();
}

async function getLoadedSnapshot(): Promise<LoadedSnapshot> {
  if (import.meta.env.DEV) {
    return loadDevelopmentSnapshot();
  }
  productionSnapshotPromise ??= loadBuildSnapshot();
  return productionSnapshotPromise;
}

export async function getSnapshot(): Promise<SiteSnapshot> {
  return (await getLoadedSnapshot()).snapshot;
}

export async function getBuildManifest(): Promise<BuildManifest> {
  const loaded = await getLoadedSnapshot();
  const buildCommit =
    (
      process.env.WORKERS_CI_COMMIT_SHA ??
      process.env.GITHUB_SHA ??
      process.env.CF_PAGES_COMMIT_SHA ??
      'local'
    ).trim() || 'local';
  return buildManifestSchema.parse({
    revision: loaded.snapshot.revision,
    snapshotKey: loaded.snapshotKey,
    publishedAt: loaded.publishedAt,
    builtAt: new Date().toISOString(),
    buildCommit: buildCommit.slice(0, 100),
  });
}
