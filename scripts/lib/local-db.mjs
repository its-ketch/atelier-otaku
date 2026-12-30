import { spawnSync } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

export const repoRoot = fileURLToPath(new URL('../../', import.meta.url));
export const adminConfig = `${repoRoot}apps/admin/wrangler.jsonc`;
export const stateDir = `${repoRoot}.wrangler/state`;
export const generatedDir = `${repoRoot}.wrangler/generated`;
export const databaseName = 'atelier-otaku';
export const publicBucket = 'atelier-otaku-media-public';

const wranglerBin = `${repoRoot}node_modules/wrangler/bin/wrangler.js`;

export function runWrangler(args, { capture = false } = {}) {
  const result = spawnSync(process.execPath, [wranglerBin, ...args], {
    cwd: repoRoot,
    stdio: capture ? 'pipe' : 'inherit',
    encoding: 'utf8',
    env: { ...process.env, WRANGLER_HIDE_BANNER: 'true' },
  });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    if (capture) {
      if (result.stdout) process.stderr.write(result.stdout);
      if (result.stderr) process.stderr.write(result.stderr);
    }
    throw new Error(`wrangler ${args.slice(0, 3).join(' ')} failed with status ${result.status}`);
  }
  return result.stdout ?? '';
}

export function sqlValue(value) {
  if (value === null || value === undefined) return 'NULL';
  if (typeof value === 'number') return String(value);
  if (typeof value === 'boolean') return value ? '1' : '0';
  return `'${String(value).replace(/'/g, "''")}'`;
}

export function migrate() {
  runWrangler([
    'd1',
    'migrations',
    'apply',
    databaseName,
    '--local',
    '--force',
    '--config',
    adminConfig,
    '--persist-to',
    stateDir,
  ]);
}

export async function executeSql(sqlText, fileName = 'seed.sql') {
  await mkdir(generatedDir, { recursive: true });
  const sqlPath = `${generatedDir}/${fileName}`;
  await writeFile(sqlPath, sqlText, 'utf8');
  runWrangler(
    [
      'd1',
      'execute',
      databaseName,
      '--local',
      '--file',
      sqlPath,
      '--yes',
      '--config',
      adminConfig,
      '--persist-to',
      stateDir,
    ],
    { capture: true },
  );
  return sqlPath;
}

export function queryLocalD1(sql) {
  const output = runWrangler(
    [
      'd1',
      'execute',
      databaseName,
      '--local',
      '--command',
      sql,
      '--json',
      '--config',
      adminConfig,
      '--persist-to',
      stateDir,
    ],
    { capture: true },
  );
  const parsed = JSON.parse(output);
  const first = Array.isArray(parsed) ? parsed[0] : parsed;
  return Array.isArray(first?.results) ? first.results : [];
}

export function uploadLocalR2Object(
  { key, filePath, contentType, cacheControl = 'public, max-age=31536000, immutable' },
  { retries = 2 } = {},
) {
  const args = [
    'r2',
    'object',
    'put',
    `${publicBucket}/${key}`,
    '--local',
    '--file',
    filePath,
    '--content-type',
    contentType,
    '--cache-control',
    cacheControl,
    '--config',
    adminConfig,
    '--persist-to',
    stateDir,
  ];
  let lastError = null;
  for (let attempt = 1; attempt <= retries; attempt += 1) {
    try {
      runWrangler(args, { capture: true });
      return;
    } catch (error) {
      lastError = error;
      if (attempt < retries) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 250);
    }
  }
  throw lastError;
}
