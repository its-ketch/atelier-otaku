import { spawn, spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { findBusyPorts } from '../../../scripts/lib/ports.mjs';

const packageDir = fileURLToPath(new URL('..', import.meta.url));
const astroBin = resolve(packageDir, 'node_modules/astro/bin/astro.mjs');
const wranglerBin = resolve(packageDir, '../../node_modules/wrangler/bin/wrangler.js');
const devPorts = [4321, 8788];

const busyPorts = await findBusyPorts(devPorts);
if (busyPorts.length > 0) {
  console.error(
    `No se puede iniciar el entorno de desarrollo: puerto(s) ${busyPorts.join(', ')} ya está(n) en uso. Detén la sesión existente de \`pnpm dev\` (Ctrl+C) y comprueba los procesos con \`Get-NetTCPConnection -LocalPort 4321,8787,8788\` antes de reintentar.`,
  );
  process.exit(1);
}

const children = [
  spawn(process.execPath, [astroBin, 'dev', '--host', '127.0.0.1', '--port', '4321'], {
    cwd: packageDir,
    stdio: 'inherit',
    detached: process.platform !== 'win32',
  }),
  spawn(
    process.execPath,
    [
      wranglerBin,
      'dev',
      '--config',
      'wrangler.dev.jsonc',
      '--ip',
      '127.0.0.1',
      '--port',
      '8788',
      '--inspector-port',
      '0',
      '--persist-to',
      '../../.wrangler/state',
    ],
    {
      cwd: packageDir,
      stdio: 'inherit',
      env: { ...process.env, WRANGLER_HIDE_BANNER: 'true' },
      detached: process.platform !== 'win32',
    },
  ),
];

let stopping = false;

function killTree(child, force = false) {
  if (!child.pid) return;
  if (process.platform === 'win32') {
    spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
    return;
  }
  try {
    process.kill(-child.pid, force ? 'SIGKILL' : 'SIGTERM');
  } catch {
    try {
      child.kill(force ? 'SIGKILL' : 'SIGTERM');
    } catch {
      // The process has already exited.
    }
  }
}

function shutdown(code = 0) {
  if (stopping) return;
  stopping = true;
  const pending = [];
  for (const child of children) {
    if (child.exitCode === null && child.signalCode === null) {
      pending.push(child);
      killTree(child);
    }
  }
  if (pending.length === 0) {
    process.exit(code);
  }
  const forceTimer = setTimeout(() => {
    for (const child of pending) killTree(child, true);
    process.exit(code);
  }, 2000);
  forceTimer.unref();
  let remaining = pending.length;
  for (const child of pending) {
    child.once('exit', () => {
      remaining -= 1;
      if (remaining === 0) {
        clearTimeout(forceTimer);
        process.exit(code);
      }
    });
  }
}

for (const child of children) {
  child.on('error', () => shutdown(1));
  child.on('exit', (code) => {
    if (!stopping) shutdown(code ?? 0);
  });
}

process.on('SIGINT', () => shutdown(0));
process.on('SIGTERM', () => shutdown(0));
process.on('exit', () => {
  for (const child of children) {
    if (child.exitCode === null && child.signalCode === null) killTree(child, true);
  }
});
