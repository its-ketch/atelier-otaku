import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { imageExtension, MAX_SOURCE_BYTES } from '../packages/shared/src/index.ts';
import {
  executeSql,
  migrate,
  queryLocalD1,
  repoRoot,
  sqlValue,
  uploadLocalR2Object,
} from './lib/local-db.mjs';
import { findBusyPorts } from './lib/ports.mjs';
import {
  DEFAULT_CATEGORY_SLUGS,
  ensureAllowedWallapopUrl,
  extractApiPage,
  extractProfileData,
  ITEM_PATH_PATTERN,
  mergeItemPage,
  needsItemPage,
  normaliseWallapopItem,
  PROFILE_URL,
  parseItemPage,
  prepareCatalog,
  USER_AGENT,
  USER_ITEMS_PATH_PATTERN,
  validateOverrides,
  WALLAPOP_API_HOSTS,
  WALLAPOP_CDN_HOSTS,
  WALLAPOP_PAGE_HOSTS,
} from './lib/wallapop.mjs';
import { processImageBuffer } from './lib/wallapop-images.mjs';

const args = process.argv.slice(2);
if (args.includes('--help') || args.includes('-h')) {
  console.log(
    'Uso: pnpm seed:wallapop [--refresh]\n\n' +
      'Importa el catálogo público real de Wallapop en el estado local (.wrangler/state).\n' +
      'Detén antes `pnpm dev` y ejecuta `pnpm db:reset:local` para partir de un estado limpio.\n' +
      '--refresh ignora la caché de red bajo .wrangler/wallapop/cache y vuelve a descargar.',
  );
  process.exit(0);
}
const unknownArgs = args.filter((arg) => arg !== '--refresh');
if (unknownArgs.length > 0) {
  console.error(`Argumento no permitido: ${unknownArgs.join(', ')}`);
  process.exit(1);
}
const refresh = args.includes('--refresh');

const wallapopDir = `${repoRoot}.wrangler/wallapop`;
const cacheDir = `${wallapopDir}/cache`;
const mediaCacheDir = `${wallapopDir}/media`;
const processedDir = `${wallapopDir}/processed`;
const overridesPath = `${wallapopDir}/overrides.json`;
const reviewPath = `${wallapopDir}/review.json`;

function hashToken(value) {
  return createHash('sha256').update(value).digest('hex').slice(0, 20);
}

async function readTextFileIfAllowed(path, allowCache) {
  if (!allowCache || !existsSync(path)) return null;
  return readFile(path, 'utf8');
}

async function fetchBounded(
  url,
  { hosts, pathPattern = null, headers = {}, maxBytes, timeoutMs = 30000, label },
) {
  ensureAllowedWallapopUrl(url, hosts, pathPattern);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    let response;
    try {
      response = await fetch(url, {
        headers: { 'user-agent': USER_AGENT, ...headers },
        redirect: 'manual',
        signal: controller.signal,
      });
    } catch (error) {
      const reason = error?.name === 'AbortError' ? 'tiempo de espera agotado' : error.message;
      throw new Error(`${label}: no se pudo descargar (${reason})`);
    }
    if (response.status >= 300 && response.status < 400) {
      throw new Error(`${label}: redirección no permitida (${response.status})`);
    }
    if (!response.ok) {
      throw new Error(`${label}: HTTP ${response.status}`);
    }
    const contentLength = Number(response.headers.get('content-length') ?? '0');
    if (Number.isFinite(contentLength) && contentLength > maxBytes) {
      throw new Error(`${label}: la respuesta supera el tamaño máximo permitido`);
    }
    const reader = response.body?.getReader();
    if (!reader) throw new Error(`${label}: respuesta sin cuerpo`);
    const chunks = [];
    let total = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel();
        throw new Error(`${label}: la respuesta supera el tamaño máximo permitido`);
      }
      chunks.push(Buffer.from(value));
    }
    return Buffer.concat(chunks, total);
  } finally {
    clearTimeout(timer);
  }
}

async function fetchProfileHtml() {
  await mkdir(cacheDir, { recursive: true });
  const cachePath = `${cacheDir}/profile.html`;
  const cached = await readTextFileIfAllowed(cachePath, !refresh);
  if (cached) return { html: cached, fromCache: true };
  const bytes = await fetchBounded(PROFILE_URL, {
    hosts: WALLAPOP_PAGE_HOSTS,
    headers: { accept: 'text/html,application/xhtml+xml' },
    maxBytes: 5 * 1024 * 1024,
    label: 'Perfil de Wallapop',
  });
  const html = bytes.toString('utf8');
  await writeFile(cachePath, html, 'utf8');
  return { html, fromCache: false };
}

async function fetchApiPage(userId, token) {
  const cachePath = `${cacheDir}/api-${hashToken(token)}.json`;
  const cached = await readTextFileIfAllowed(cachePath, !refresh);
  if (cached) return { json: JSON.parse(cached), fromCache: true };
  const url = `https://api.wallapop.com/api/v3/users/${encodeURIComponent(userId)}/items?since=${encodeURIComponent(token)}`;
  const bytes = await fetchBounded(url, {
    hosts: WALLAPOP_API_HOSTS,
    pathPattern: USER_ITEMS_PATH_PATTERN,
    headers: {
      accept: 'application/json',
      'accept-language': 'es-ES,es;q=0.9',
      'x-deviceos': '0',
      'x-deviceid': '00000000-0000-4000-8000-000000000000',
      'x-devicetoken': '00000000-0000-4000-8000-000000000000',
    },
    maxBytes: 5 * 1024 * 1024,
    label: 'Paginación de Wallapop',
  });
  const text = bytes.toString('utf8');
  await writeFile(cachePath, text, 'utf8');
  return { json: JSON.parse(text), fromCache: false };
}

async function fetchItemPageHtml(slug) {
  await mkdir(cacheDir, { recursive: true });
  const cachePath = `${cacheDir}/item-${slug}.html`;
  const cached = await readTextFileIfAllowed(cachePath, !refresh);
  if (cached) return { html: cached, fromCache: true };
  const url = `https://es.wallapop.com/item/${slug}`;
  const bytes = await fetchBounded(url, {
    hosts: WALLAPOP_PAGE_HOSTS,
    pathPattern: ITEM_PATH_PATTERN,
    headers: { accept: 'text/html,application/xhtml+xml' },
    maxBytes: 5 * 1024 * 1024,
    label: `Artículo ${slug}`,
  });
  const html = bytes.toString('utf8');
  await writeFile(cachePath, html, 'utf8');
  return { html, fromCache: false };
}

async function fetchSourceImage(url) {
  await mkdir(mediaCacheDir, { recursive: true });
  const key = hashToken(url);
  const cachePath = `${mediaCacheDir}/${key}.source`;
  if (!refresh && existsSync(cachePath)) {
    return { bytes: await readFile(cachePath), fromCache: true };
  }
  const bytes = await fetchBounded(url, {
    hosts: WALLAPOP_CDN_HOSTS,
    headers: { accept: 'image/avif,image/webp,image/*,*/*;q=0.8' },
    maxBytes: MAX_SOURCE_BYTES,
    label: 'Imagen de Wallapop',
  });
  await writeFile(cachePath, bytes);
  return { bytes, fromCache: false };
}

function buildWallapopSeedSql(products) {
  const statements = ['DELETE FROM product_images;', 'DELETE FROM products;'];
  for (const product of products) {
    statements.push(
      `INSERT INTO products (id, slug, title, description, price_cents, currency, category_id, status, availability, is_featured, wallapop_url, instagram_url, materials, dimensions, care, published_at, sold_at, created_at, updated_at) VALUES (${[
        sqlValue(product.id),
        sqlValue(product.slug),
        sqlValue(product.title),
        sqlValue(product.description),
        sqlValue(product.priceCents),
        sqlValue(product.currency),
        sqlValue(product.categoryId),
        sqlValue(product.status),
        sqlValue(product.availability),
        sqlValue(product.isFeatured),
        sqlValue(product.wallapopUrl),
        sqlValue(product.instagramUrl),
        sqlValue(product.materials),
        sqlValue(product.dimensions),
        sqlValue(product.care),
        sqlValue(product.publishedAt),
        sqlValue(product.soldAt),
        sqlValue(product.createdAt),
        sqlValue(product.updatedAt),
      ].join(', ')});`,
    );
    for (const image of product.images) {
      statements.push(
        `INSERT INTO product_images (id, product_id, base_key, alt_text, format, variant_widths_json, width, height, position, created_at) VALUES (${[
          sqlValue(image.id),
          sqlValue(product.id),
          sqlValue(image.baseKey),
          sqlValue(image.altText),
          sqlValue(image.format),
          sqlValue(JSON.stringify(image.variantWidths)),
          sqlValue(image.width),
          sqlValue(image.height),
          sqlValue(image.position),
          sqlValue(product.createdAt),
        ].join(', ')});`,
      );
    }
  }
  return `${statements.join('\n')}\n`;
}

async function ensureOverridesFile(categorySlugs) {
  await mkdir(wallapopDir, { recursive: true });
  if (!existsSync(overridesPath)) {
    await writeFile(overridesPath, `${JSON.stringify({ items: {} }, null, 2)}\n`, 'utf8');
    console.log(`Creado archivo de overrides vacío: ${overridesPath}`);
  }
  let parsed;
  try {
    parsed = JSON.parse(await readFile(overridesPath, 'utf8'));
  } catch (error) {
    throw new Error(
      `El archivo de overrides no es JSON válido (${overridesPath}): ${error.message}`,
    );
  }
  return validateOverrides(parsed, { categorySlugs });
}

async function main() {
  const busyPorts = await findBusyPorts([4321, 8787, 8788]);
  if (busyPorts.length > 0) {
    throw new Error(
      `Detén primero \`pnpm dev\`: el puerto ${busyPorts.join(', ')} está en uso. El seed local escribe en .wrangler/state y no debe ejecutarse con los servidores de desarrollo activos.`,
    );
  }

  migrate();

  const categoryRows = queryLocalD1(
    'SELECT id, slug, name FROM categories ORDER BY position, slug;',
  );
  const categoriesBySlug = new Map(categoryRows.map((row) => [row.slug, row]));
  const missingCategories = DEFAULT_CATEGORY_SLUGS.filter((slug) => !categoriesBySlug.has(slug));
  if (missingCategories.length > 0) {
    throw new Error(
      `Faltan categorías locales (${missingCategories.join(', ')}). Ejecuta antes \`pnpm db:reset:local\` para partir de los datos de fixture y después repite \`pnpm seed:wallapop\`.`,
    );
  }
  const contentCount = Number(
    queryLocalD1('SELECT COUNT(*) AS count FROM site_content;')[0]?.count ?? 0,
  );
  if (contentCount < 5) {
    throw new Error(
      'El contenido del sitio local está vacío. Ejecuta antes `pnpm db:reset:local` y después repite `pnpm seed:wallapop`.',
    );
  }

  const overrides = await ensureOverridesFile([...categoriesBySlug.keys()]);

  console.log('Leyendo perfil público de Wallapop...');
  const { html: profileHtml, fromCache: profileFromCache } = await fetchProfileHtml();
  const profile = extractProfileData(profileHtml);
  const rawItems = [...profile.rawItems];
  const seenIds = new Set(
    rawItems.map((item) => (typeof item?.id === 'string' ? item.id : null)).filter(Boolean),
  );
  let next = profile.next;
  const seenTokens = new Set();
  let apiPages = 0;
  while (next) {
    if (seenTokens.has(next)) throw new Error('La paginación de Wallapop repite el mismo token');
    seenTokens.add(next);
    if (apiPages >= 20) throw new Error('Demasiadas páginas en la paginación de Wallapop');
    const { json, fromCache } = await fetchApiPage(profile.userId, next);
    const page = extractApiPage(json);
    apiPages += 1;
    let added = 0;
    for (const rawItem of page.rawItems) {
      const id = typeof rawItem?.id === 'string' ? rawItem.id : null;
      if (!id || seenIds.has(id)) continue;
      seenIds.add(id);
      rawItems.push(rawItem);
      added += 1;
    }
    console.log(
      `  Página ${apiPages + 1}: ${page.rawItems.length} artículos (${added} nuevos)${fromCache ? ' [caché]' : ''}`,
    );
    next = page.next;
  }
  if (profile.publishedCount !== null && profile.publishedCount !== rawItems.length) {
    console.warn(
      `Aviso: el perfil indica ${profile.publishedCount} publicados pero se han leído ${rawItems.length} artículos. No se inventan artículos ausentes.`,
    );
  }
  console.log(
    `Leídos ${rawItems.length} artículos${profileFromCache ? ' (perfil desde caché; usa --refresh para actualizar)' : ''}.`,
  );

  const mergedRawItems = [];
  for (const rawItem of rawItems) {
    let current = rawItem;
    if (needsItemPage(current)) {
      const rawSlug = typeof current?.slug === 'string' ? current.slug.trim() : '';
      if (!rawSlug) {
        throw new Error(
          `El artículo ${String(current?.id ?? '(sin id)')} no tiene slug y necesita consultar su página`,
        );
      }
      console.log(`  Completando datos desde la página del artículo: ${rawSlug}`);
      const { html } = await fetchItemPageHtml(rawSlug);
      current = mergeItemPage(current, parseItemPage(html));
    }
    mergedRawItems.push(current);
  }

  const normalised = [];
  const normaliseErrors = [];
  for (const rawItem of mergedRawItems) {
    try {
      normalised.push(normaliseWallapopItem(rawItem));
    } catch (error) {
      normaliseErrors.push(`[${String(rawItem?.id ?? '?')}] ${error.message}`);
    }
  }
  if (normaliseErrors.length > 0) {
    throw new Error(
      `No se pudieron validar ${normaliseErrors.length} artículos:\n${normaliseErrors.join('\n')}`,
    );
  }

  const now = new Date().toISOString();
  const prepared = prepareCatalog(normalised, overrides, { categoriesBySlug, now });

  let totalImages = 0;
  let totalVariants = 0;
  const progressTotal = prepared.products.length;
  for (const [productIndex, product] of prepared.products.entries()) {
    for (const image of product.images) {
      const { bytes } = await fetchSourceImage(image.sourceUrl);
      let processed;
      try {
        processed = await processImageBuffer(bytes, { altText: image.altText });
      } catch (error) {
        throw new Error(
          `No se pudo procesar una imagen de "${product.title}" (${product.wallapopId}): ${error.message}`,
        );
      }
      const extension = imageExtension(processed.format);
      const formatDir = `${processedDir}/${product.id}/${image.id}`;
      await mkdir(formatDir, { recursive: true });
      for (const variant of processed.variants) {
        const filePath = `${formatDir}/${variant.width}.${extension}`;
        await writeFile(filePath, variant.bytes);
        uploadLocalR2Object({
          key: `${image.baseKey}/${variant.width}.${extension}`,
          filePath,
          contentType: processed.format === 'webp' ? 'image/webp' : 'image/jpeg',
        });
        totalVariants += 1;
      }
      image.format = processed.format;
      image.variantWidths = processed.variantWidths;
      image.width = processed.width;
      image.height = processed.height;
      delete image.sourceUrl;
      delete image.sourceImageId;
      totalImages += 1;
    }
    console.log(
      `[${productIndex + 1}/${progressTotal}] ${product.title} (${product.categorySlug}, ${product.images.length} fotos)`,
    );
  }

  const sqlPath = await executeSql(buildWallapopSeedSql(prepared.products), 'wallapop-seed.sql');

  const categoryCounts = {};
  for (const product of prepared.products) {
    categoryCounts[product.categorySlug] = (categoryCounts[product.categorySlug] ?? 0) + 1;
  }
  const review = {
    generatedAt: now,
    source: PROFILE_URL,
    wallapopUserId: profile.userId,
    fromCache: profileFromCache,
    totals: {
      itemsFound: normalised.length,
      products: prepared.products.length,
      excluded: prepared.excluded.length,
      images: totalImages,
      variants: totalVariants,
      categoryCounts,
    },
    warnings: prepared.warnings,
    excluded: prepared.excluded,
    products: prepared.mapping,
  };
  await writeFile(reviewPath, `${JSON.stringify(review, null, 2)}\n`, 'utf8');

  console.log('\nImportación local de Wallapop completada:');
  console.log(`- Artículos encontrados: ${normalised.length}`);
  console.log(`- Productos importados: ${prepared.products.length}`);
  console.log(
    `- Categorías: ${Object.entries(categoryCounts)
      .map(([slug, count]) => `${slug} ${count}`)
      .join(', ')}`,
  );
  console.log(`- Excluidos por override: ${prepared.excluded.length}`);
  console.log(`- Imágenes procesadas: ${totalImages} (${totalVariants} variantes en R2 local)`);
  console.log(`- SQL generado: ${sqlPath}`);
  console.log(`- Overrides: ${overridesPath}`);
  console.log(`- Revisión: ${reviewPath}`);
  if (prepared.warnings.length > 0) {
    console.log(`- Avisos: ${prepared.warnings.length}`);
    for (const warning of prepared.warnings) console.log(`  · ${warning}`);
  }
  console.log(
    '\nSiguiente paso: `pnpm dev`, revisa Productos/Ajustes en http://127.0.0.1:8787, pulsa "Publicar cambios" y comprueba http://127.0.0.1:4321.',
  );
}

try {
  await main();
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
}
