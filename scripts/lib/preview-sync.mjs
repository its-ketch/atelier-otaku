import { existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { imageVariantKey } from '../../packages/shared/src/index.ts';
import {
  publicBucket as LOCAL_PUBLIC_BUCKET,
  queryLocalD1,
  runWrangler,
  sqlValue,
  stateDir,
} from './local-db.mjs';
import { findBusyPorts } from './ports.mjs';
import {
  PREVIEW_D1_NAME,
  PREVIEW_PUBLIC_BUCKET,
  repoRoot,
  runWranglerAsync,
  writeAdminPreviewConfig,
} from './preview.mjs';

const GENERATED_SEED_PATH = join(repoRoot, '.wrangler', 'generated', 'preview-seed.sql');
const PREVIEW_CONFIG_ARG = 'apps/admin/wrangler.preview.jsonc';

const TABLE_COLUMNS = {
  categories: ['id', 'slug', 'name', 'position', 'created_at', 'updated_at'],
  products: [
    'id',
    'slug',
    'title',
    'description',
    'price_cents',
    'currency',
    'category_id',
    'status',
    'availability',
    'is_featured',
    'wallapop_url',
    'instagram_url',
    'materials',
    'dimensions',
    'care',
    'published_at',
    'sold_at',
    'created_at',
    'updated_at',
  ],
  product_images: [
    'id',
    'product_id',
    'base_key',
    'alt_text',
    'format',
    'variant_widths_json',
    'width',
    'height',
    'position',
    'created_at',
  ],
  content_images: [
    'id',
    'base_key',
    'alt_text',
    'format',
    'variant_widths_json',
    'width',
    'height',
    'created_at',
  ],
  site_content: ['key', 'value_json', 'updated_at'],
};

const RESET_TABLES = [
  'commission_rate_limits',
  'commission_requests',
  'audit_log',
  'publish_events',
  'product_images',
  'content_images',
  'products',
  'categories',
  'site_content',
];

function insertStatements(table, rows) {
  if (!Array.isArray(rows) || rows.length === 0) return [];
  const columns = TABLE_COLUMNS[table];
  if (!columns) throw new Error(`Tabla no permitida en la semilla de preview: ${table}`);
  return rows.map(
    (row) =>
      `INSERT INTO ${table} (${columns.join(', ')}) VALUES (${columns
        .map((column) => sqlValue(row[column]))
        .join(', ')});`,
  );
}

export function buildPreviewSeedSql(data) {
  const statements = [
    'PRAGMA defer_foreign_keys = ON;',
    ...RESET_TABLES.map((table) => `DELETE FROM ${table};`),
    ...insertStatements('categories', data.categories),
    ...insertStatements('products', data.products),
    ...insertStatements('product_images', data.productImages),
    ...insertStatements('content_images', data.contentImages),
    ...insertStatements('site_content', data.siteContent),
  ];
  return `${statements.join('\n')}\n`;
}

export function collectRequiredMediaKeys(productImages, contentImages) {
  const keys = new Set();
  for (const row of [...productImages, ...contentImages]) {
    let widths;
    try {
      widths = JSON.parse(String(row.variant_widths_json));
    } catch {
      throw new Error(`variant_widths_json inválido en la imagen ${String(row.id)}`);
    }
    if (!Array.isArray(widths) || widths.length === 0) {
      throw new Error(`Sin anchos de variante en la imagen ${String(row.id)}`);
    }
    for (const width of widths) {
      const numericWidth = Number(width);
      if (!Number.isInteger(numericWidth) || numericWidth <= 0) {
        throw new Error(`Ancho de variante inválido en la imagen ${String(row.id)}`);
      }
      keys.add(imageVariantKey(String(row.base_key), numericWidth, String(row.format)));
    }
  }
  return [...keys].sort();
}

function contentTypeForExtension(key) {
  const lower = key.toLowerCase();
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.png')) return 'image/png';
  return 'image/jpeg';
}

export function readLocalPublicR2Entries() {
  const metadataDir = join(stateDir, 'v3', 'r2', 'miniflare-R2BucketObject');
  const blobsDir = join(stateDir, 'v3', 'r2', LOCAL_PUBLIC_BUCKET, 'blobs');
  if (!existsSync(metadataDir) || !existsSync(blobsDir)) {
    throw new Error(
      'No se encontró el R2 público local en .wrangler/state. Ejecuta antes la semilla local (pnpm db:reset:local / pnpm seed:wallapop).',
    );
  }
  let selected = null;
  for (const fileName of readdirSync(metadataDir).filter(
    (name) => name.endsWith('.sqlite') && name !== 'metadata.sqlite',
  )) {
    const db = new DatabaseSync(join(metadataDir, fileName), { readOnly: true });
    let rows = [];
    try {
      rows = db
        .prepare('SELECT key, blob_id, size, http_metadata FROM _mf_objects')
        .all()
        .filter((row) => {
          const key = String(row.key);
          return key.startsWith('products/') || key.startsWith('content/');
        });
    } catch {
      rows = [];
    } finally {
      db.close();
    }
    if (rows.length > 0) {
      if (selected !== null) {
        throw new Error('Hay más de un almacén R2 local con medios; detén procesos y reintenta');
      }
      selected = rows;
    }
  }
  if (!selected) {
    throw new Error('No se encontraron objetos de medios en el R2 público local');
  }
  const entries = new Map();
  for (const row of selected) {
    const metadata = JSON.parse(String(row.http_metadata || '{}'));
    entries.set(String(row.key), {
      blobPath: join(blobsDir, String(row.blob_id)),
      size: Number(row.size),
      contentType:
        typeof metadata.contentType === 'string'
          ? metadata.contentType
          : contentTypeForExtension(String(row.key)),
      cacheControl:
        typeof metadata.cacheControl === 'string'
          ? metadata.cacheControl
          : 'public, max-age=31536000, immutable',
    });
  }
  return entries;
}

function queryRemotePreviewCounts() {
  const output = runWrangler(
    [
      'd1',
      'execute',
      PREVIEW_D1_NAME,
      '--remote',
      '--json',
      '--config',
      PREVIEW_CONFIG_ARG,
      '--command',
      'SELECT (SELECT COUNT(*) FROM products) AS products, (SELECT COUNT(*) FROM product_images) AS product_images, (SELECT COUNT(*) FROM categories) AS categories, (SELECT COUNT(*) FROM site_content) AS site_content;',
    ],
    { capture: true },
  );
  const parsed = JSON.parse(output);
  const first = Array.isArray(parsed) ? parsed[0] : parsed;
  return Array.isArray(first?.results) ? first.results[0] : null;
}

async function uploadObjectWithRetry(entry, attempts = 3) {
  const args = [
    'r2',
    'object',
    'put',
    `${PREVIEW_PUBLIC_BUCKET}/${entry.key}`,
    '--remote',
    '--file',
    entry.blobPath,
    '--content-type',
    entry.contentType,
    '--cache-control',
    entry.cacheControl,
    '--config',
    PREVIEW_CONFIG_ARG,
  ];
  let lastError = null;
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      await runWranglerAsync(args);
      return;
    } catch (error) {
      lastError = error;
      if (attempt < attempts) {
        await new Promise((resolve) => setTimeout(resolve, 400 * attempt));
      }
    }
  }
  throw lastError;
}

async function uploadMediaEntries(entries) {
  const concurrency = Math.min(4, entries.length);
  let nextIndex = 0;
  let completed = 0;
  const logProgress = () => {
    if (completed === entries.length || completed % 25 === 0) {
      console.log(`  medios subidos: ${completed}/${entries.length}`);
    }
  };
  const worker = async () => {
    while (true) {
      const index = nextIndex;
      nextIndex += 1;
      const entry = entries[index];
      if (!entry) return;
      await uploadObjectWithRetry(entry);
      completed += 1;
      logProgress();
    }
  };
  await Promise.all(Array.from({ length: concurrency }, () => worker()));
}

export async function syncPreviewResources(config) {
  const busyPorts = await findBusyPorts([4321, 8787, 8788]);
  if (busyPorts.length > 0) {
    throw new Error(
      `Detén primero el servidor de desarrollo local (puertos ocupados: ${busyPorts.join(', ')}).`,
    );
  }

  console.log('Leyendo D1 local…');
  const categories = queryLocalD1(
    'SELECT id, slug, name, position, created_at, updated_at FROM categories ORDER BY position, id;',
  );
  const products = queryLocalD1(
    'SELECT id, slug, title, description, price_cents, currency, category_id, status, availability, is_featured, wallapop_url, instagram_url, materials, dimensions, care, published_at, sold_at, created_at, updated_at FROM products ORDER BY id;',
  );
  const productImages = queryLocalD1(
    'SELECT id, product_id, base_key, alt_text, format, variant_widths_json, width, height, position, created_at FROM product_images ORDER BY product_id, position, id;',
  );
  const contentImages = queryLocalD1(
    'SELECT id, base_key, alt_text, format, variant_widths_json, width, height, created_at FROM content_images ORDER BY id;',
  );
  const siteContent = queryLocalD1(
    'SELECT key, value_json, updated_at FROM site_content ORDER BY key;',
  );
  if (products.length === 0 || siteContent.length === 0) {
    throw new Error(
      'El D1 local está vacío. Prepara los datos locales (pnpm db:seed:local o pnpm seed:wallapop) antes de sincronizar.',
    );
  }

  const localR2 = readLocalPublicR2Entries();
  const requiredKeys = collectRequiredMediaKeys(productImages, contentImages);
  const missingKeys = requiredKeys.filter((key) => !localR2.has(key));
  if (missingKeys.length > 0) {
    throw new Error(
      `Faltan ${missingKeys.length} objeto(s) en el R2 público local (p. ej. ${missingKeys
        .slice(0, 3)
        .join(', ')}). Revisa la semilla local antes de sincronizar.`,
    );
  }
  const mediaEntries = requiredKeys.map((key) => {
    const entry = localR2.get(key);
    if (!entry) throw new Error(`Objeto local ausente: ${key}`);
    return { key, ...entry };
  });
  for (const entry of mediaEntries) {
    if (!existsSync(entry.blobPath)) {
      throw new Error(`No existe el blob local de ${entry.key}`);
    }
  }

  const seedSql = buildPreviewSeedSql({
    categories,
    products,
    productImages,
    contentImages,
    siteContent,
  });
  mkdirSync(join(repoRoot, '.wrangler', 'generated'), { recursive: true });
  writeFileSync(GENERATED_SEED_PATH, seedSql, 'utf8');
  console.log(
    `Datos locales: ${categories.length} categorías, ${products.length} productos, ${productImages.length} imágenes de producto, ${contentImages.length} imágenes de contenido, ${siteContent.length} claves de contenido.`,
  );
  console.log(`Medios a subir: ${mediaEntries.length} objetos referenciados.`);

  writeAdminPreviewConfig(config);
  console.log('Aplicando migraciones en la D1 de preview…');
  runWrangler([
    'd1',
    'migrations',
    'apply',
    PREVIEW_D1_NAME,
    '--remote',
    '--force',
    '--config',
    PREVIEW_CONFIG_ARG,
  ]);

  console.log('Reemplazando catálogo/contenido en la D1 de preview…');
  runWrangler(
    [
      'd1',
      'execute',
      PREVIEW_D1_NAME,
      '--remote',
      '--file',
      '.wrangler/generated/preview-seed.sql',
      '--yes',
      '--config',
      PREVIEW_CONFIG_ARG,
    ],
    { capture: true },
  );

  console.log('Subiendo medios al R2 público de preview…');
  await uploadMediaEntries(mediaEntries);

  const remoteCounts = queryRemotePreviewCounts();
  if (remoteCounts) {
    console.log(
      `Preview verificada: ${remoteCounts.products} productos, ${remoteCounts.product_images} imágenes de producto, ${remoteCounts.categories} categorías, ${remoteCounts.site_content} claves de contenido.`,
    );
  }
  console.log('Sincronización completada. Siguiente: publica desde el admin preview.');
}
