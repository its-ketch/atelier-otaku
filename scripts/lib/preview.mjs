import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const repoRoot = fileURLToPath(new URL('../../', import.meta.url));
export const PREVIEW_CONFIG_PATH = join(repoRoot, '.wrangler', 'preview.json');
export const PREVIEW_EXAMPLE_PATH = join(repoRoot, 'preview.config.example.json');
export const ADMIN_PREVIEW_CONFIG_PATH = join(repoRoot, 'apps', 'admin', 'wrangler.preview.jsonc');
export const ADMIN_PREVIEW_WORKER = 'atelier-admin-preview';
export const PUBLIC_PREVIEW_WORKER = 'atelier-public-web-preview';
export const PREVIEW_D1_NAME = 'atelier-otaku-preview';
export const PREVIEW_PUBLIC_BUCKET = 'atelier-otaku-media-preview-public';
export const PREVIEW_PRIVATE_BUCKET = 'atelier-otaku-media-preview-private';

const wranglerBin = join(repoRoot, 'node_modules', 'wrangler', 'bin', 'wrangler.js');
const viteBin = join(repoRoot, 'apps', 'admin', 'node_modules', 'vite', 'bin', 'vite.js');
const astroBin = join(repoRoot, 'apps', 'public', 'node_modules', 'astro', 'bin', 'astro.mjs');

function isPlaceholder(value) {
  return (
    typeof value !== 'string' ||
    value.trim() === '' ||
    value.includes('REPLACE_WITH') ||
    value.includes('REPLACE')
  );
}

function cleanValue(value) {
  return isPlaceholder(value) ? '' : value.trim();
}

export function validatePreviewConfig(
  raw,
  { requireAccess = false, requireR2DevUrl = false } = {},
) {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('La configuración de preview debe ser un objeto JSON');
  }
  const workersDevSubdomain = cleanValue(raw.workersDevSubdomain);
  if (!/^[a-z0-9-]+$/i.test(workersDevSubdomain)) {
    throw new Error('workersDevSubdomain debe ser un subdominio workers.dev válido');
  }
  const admin = raw.admin;
  if (admin === null || typeof admin !== 'object' || Array.isArray(admin)) {
    throw new Error('Falta el bloque admin en la configuración de preview');
  }
  const d1DatabaseId = cleanValue(admin.d1DatabaseId);
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(d1DatabaseId)) {
    throw new Error(
      'admin.d1DatabaseId no es válido. Crea la D1 de preview y pega su database_id real.',
    );
  }
  const adminEmails = cleanValue(admin.adminEmails);
  const accessTeamDomain = cleanValue(admin.accessTeamDomain);
  const accessAud = cleanValue(admin.accessAud);
  if (accessTeamDomain && !accessTeamDomain.startsWith('https://')) {
    throw new Error('admin.accessTeamDomain debe empezar por https://');
  }
  if (requireAccess && (!adminEmails || !accessTeamDomain || !accessAud)) {
    throw new Error(
      'Faltan adminEmails, accessTeamDomain o accessAud en la configuración de preview',
    );
  }
  let publicR2DevUrl = cleanValue(raw.publicR2DevUrl).replace(/\/+$/, '');
  if (publicR2DevUrl) {
    let parsed;
    try {
      parsed = new URL(publicR2DevUrl);
    } catch {
      throw new Error('publicR2DevUrl no es una URL válida');
    }
    if (parsed.protocol !== 'https:' || !parsed.hostname.endsWith('.r2.dev')) {
      throw new Error('publicR2DevUrl debe ser una URL https://pub-….r2.dev');
    }
  }
  if (requireR2DevUrl && !publicR2DevUrl) {
    throw new Error(
      'Falta publicR2DevUrl. Activa la URL pública r2.dev del bucket público de preview y pégala en .wrangler/preview.json.',
    );
  }
  if (requireR2DevUrl) publicR2DevUrl = publicR2DevUrl.replace(/\/+$/, '');
  return {
    workersDevSubdomain,
    admin: { d1DatabaseId, adminEmails, accessTeamDomain, accessAud },
    publicR2DevUrl,
  };
}

export function loadPreviewConfig(options = {}) {
  if (!existsSync(PREVIEW_CONFIG_PATH)) {
    throw new Error(
      `No existe .wrangler/preview.json. Copia preview.config.example.json a .wrangler/preview.json y rellena los valores.`,
    );
  }
  let raw;
  try {
    raw = JSON.parse(readFileSync(PREVIEW_CONFIG_PATH, 'utf8'));
  } catch {
    throw new Error('.wrangler/preview.json no es JSON válido');
  }
  return validatePreviewConfig(raw, options);
}

export function adminPreviewUrl(config) {
  return `https://${ADMIN_PREVIEW_WORKER}.${config.workersDevSubdomain}.workers.dev`;
}

export function publicPreviewUrl(config) {
  return `https://${PUBLIC_PREVIEW_WORKER}.${config.workersDevSubdomain}.workers.dev`;
}

export function previewMediaBaseUrl(config) {
  return `${publicPreviewUrl(config)}/media`;
}

export function writeAdminPreviewConfig(config) {
  const { admin } = config;
  const previewConfig = {
    $schema: '../../node_modules/wrangler/config-schema.json',
    name: ADMIN_PREVIEW_WORKER,
    main: 'src/worker/index.ts',
    compatibility_date: '2026-12-01',
    upload_source_maps: false,
    workers_dev: true,
    preview_urls: false,
    observability: { enabled: true },
    assets: {
      not_found_handling: 'single-page-application',
      run_worker_first: ['/api/*', '/dev/*'],
    },
    d1_databases: [
      {
        binding: 'DB',
        database_name: PREVIEW_D1_NAME,
        database_id: admin.d1DatabaseId,
        migrations_dir: 'migrations',
      },
    ],
    r2_buckets: [
      { binding: 'MEDIA_PUBLIC', bucket_name: PREVIEW_PUBLIC_BUCKET },
      { binding: 'MEDIA_PRIVATE', bucket_name: PREVIEW_PRIVATE_BUCKET },
    ],
    vars: {
      ENVIRONMENT: 'production',
      ADMIN_EMAILS: admin.adminEmails,
      ACCESS_TEAM_DOMAIN: admin.accessTeamDomain,
      ACCESS_AUD: admin.accessAud,
      PUBLIC_BUILD_MANIFEST_URL: `${publicPreviewUrl(config)}/build.json`,
      RESEND_FROM_EMAIL: '',
      COMMISSION_NOTIFICATION_EMAIL: '',
    },
  };
  mkdirSync(dirname(ADMIN_PREVIEW_CONFIG_PATH), { recursive: true });
  writeFileSync(ADMIN_PREVIEW_CONFIG_PATH, `${JSON.stringify(previewConfig, null, 2)}\n`, 'utf8');
  return previewConfig;
}

export function runWrangler(args, { cwd = repoRoot, capture = false, env } = {}) {
  const result = spawnSync(process.execPath, [wranglerBin, ...args], {
    cwd,
    stdio: capture ? 'pipe' : 'inherit',
    encoding: 'utf8',
    env: {
      ...process.env,
      WRANGLER_HIDE_BANNER: 'true',
      WRANGLER_SEND_METRICS: 'false',
      ...env,
    },
  });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    if (capture) {
      if (result.stdout) process.stderr.write(result.stdout);
      if (result.stderr) process.stderr.write(result.stderr);
    }
    throw new Error(`wrangler ${args.slice(0, 3).join(' ')} falló con código ${result.status}`);
  }
  return result.stdout ?? '';
}

export function runWranglerAsync(args, { cwd = repoRoot, env } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [wranglerBin, ...args], {
      cwd,
      stdio: ['ignore', 'pipe', 'pipe'],
      env: {
        ...process.env,
        WRANGLER_HIDE_BANNER: 'true',
        WRANGLER_SEND_METRICS: 'false',
        ...env,
      },
    });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk) => {
      stdout += chunk;
    });
    child.stderr.on('data', (chunk) => {
      stderr += chunk;
    });
    child.on('error', reject);
    child.on('close', (code) => {
      if (code === 0) resolve({ stdout, stderr });
      else {
        const detail = `${stderr}${stdout}`.trim().split('\n').slice(-12).join('\n');
        reject(new Error(`wrangler ${args.slice(0, 3).join(' ')} falló (${code}):\n${detail}`));
      }
    });
  });
}

function runLocalBin(binPath, args, { cwd, env } = {}) {
  const result = spawnSync(process.execPath, [binPath, ...args], {
    cwd,
    stdio: 'inherit',
    env: { ...process.env, ...env },
  });
  if (result.error) throw result.error;
  if (result.status !== 0) return false;
  return true;
}

export function deployAdminPreview(config) {
  const generated = writeAdminPreviewConfig(config);
  if (!generated.vars.ACCESS_TEAM_DOMAIN || !generated.vars.ACCESS_AUD) {
    console.warn(
      'Aviso: Access aún no está configurado; la API del admin rechazará todas las peticiones hasta añadir ACCESS_TEAM_DOMAIN y ACCESS_AUD.',
    );
  }
  console.log('Construyendo admin preview (modo production, sin dev auth)…');
  const built = runLocalBin(viteBin, ['build', '--mode', 'preview'], {
    cwd: join(repoRoot, 'apps', 'admin'),
  });
  if (!built) throw new Error('Falló la build del admin preview');

  const generatedConfigPath = join(
    repoRoot,
    'apps',
    'admin',
    'dist',
    'atelier_admin_preview',
    'wrangler.json',
  );
  const generatedConfig = JSON.parse(readFileSync(generatedConfigPath, 'utf8'));
  if (
    generatedConfig.name !== ADMIN_PREVIEW_WORKER ||
    generatedConfig.workers_dev !== true ||
    generatedConfig.preview_urls !== false ||
    generatedConfig.vars?.ENVIRONMENT !== 'production'
  ) {
    throw new Error(
      'La configuración generada del admin preview no coincide con la esperada; no se despliega.',
    );
  }
  if (generatedConfig.triggers && generatedConfig.triggers.crons?.length > 0) {
    throw new Error('El admin preview no debe tener cron triggers');
  }

  console.log('Desplegando admin preview…');
  runWrangler(['deploy'], { cwd: join(repoRoot, 'apps', 'admin') });
  console.log(`Admin preview: ${adminPreviewUrl(config)}`);
  return adminPreviewUrl(config);
}

export function patchPreviewStaticFiles(dir) {
  const headersPath = join(dir, '_headers');
  if (existsSync(headersPath)) {
    const headers = readFileSync(headersPath, 'utf8');
    if (!headers.includes('X-Robots-Tag:')) {
      writeFileSync(
        headersPath,
        headers.replace('/*\n', '/*\n  X-Robots-Tag: noindex, nofollow\n'),
        'utf8',
      );
    }
  }
  writeFileSync(join(dir, 'robots.txt'), 'User-agent: *\nDisallow: /\n', 'utf8');
}

export function deployPublicPreview(config) {
  if (!config.publicR2DevUrl) {
    throw new Error('Falta publicR2DevUrl en .wrangler/preview.json');
  }
  const pointerUrl = `${config.publicR2DevUrl}/current.json`;
  const mediaBaseUrl = previewMediaBaseUrl(config);
  console.log('Construyendo web pública preview (datos publicados en preview, noindex)…');
  const built = runLocalBin(astroBin, ['build'], {
    cwd: join(repoRoot, 'apps', 'public'),
    env: {
      SNAPSHOT_POINTER_URL: pointerUrl,
      PUBLIC_SNAPSHOT_URL: '',
      PUBLIC_MEDIA_BASE_URL: mediaBaseUrl,
      PUBLIC_TURNSTILE_SITE_KEY: '',
      PUBLIC_DEMO_MODE: 'true',
    },
  });
  if (!built) {
    throw new Error(
      'Falló la build pública preview. ¿Has pulsado «Publicar cambios» en el admin preview para crear current.json?',
    );
  }
  patchPreviewStaticFiles(join(repoRoot, 'apps', 'public', 'dist'));

  console.log('Desplegando web pública preview…');
  runWrangler(['deploy', '--config', 'wrangler.preview.jsonc'], {
    cwd: join(repoRoot, 'apps', 'public'),
  });
  console.log(`Web pública preview: ${publicPreviewUrl(config)}`);
  return publicPreviewUrl(config);
}
