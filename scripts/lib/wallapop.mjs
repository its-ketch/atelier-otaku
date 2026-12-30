import { createHash } from 'node:crypto';
import { AVAILABILITIES, MAX_PRODUCT_IMAGES } from '../../packages/shared/src/constants.ts';
import { productImageBaseKey } from '../../packages/shared/src/images.ts';
import { isValidSlug, slugify, uniqueSlug } from '../../packages/shared/src/slug.ts';
import { wallapopUrlSchema } from '../../packages/shared/src/urls.ts';

export const PROFILE_URL = 'https://es.wallapop.com/user/atelierotaku-460902760';
export const WALLAPOP_PAGE_HOSTS = ['es.wallapop.com'];
export const WALLAPOP_API_HOSTS = ['api.wallapop.com'];
export const WALLAPOP_CDN_HOSTS = ['cdn.wallapop.com'];
export const ITEM_PATH_PATTERN = /^\/item\/[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const USER_ITEMS_PATH_PATTERN = /^\/api\/v3\/users\/[A-Za-z0-9]+\/items$/;
export const DEFAULT_CATEGORY_SLUGS = ['pendientes', 'llaveros', 'otros'];
export const USER_AGENT = 'AtelierOtakuSiteLocalSeed/1.0 (one-time local catalog import)';
export const OVERRIDE_KEYS = ['categorySlug', 'availability', 'isFeatured', 'exclude', 'altText'];

const MAX_ID_LENGTH = 40;
const MAX_TITLE_LENGTH = 140;
const MAX_DESCRIPTION_LENGTH = 5000;
const MAX_ALT_LENGTH = 300;
const MAX_PRICE_CENTS = 100_000_000;

export function isAllowedWallapopUrl(value, hosts, pathPattern = null) {
  let url;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  if (url.protocol !== 'https:') return false;
  if (url.username !== '' || url.password !== '') return false;
  if (url.port !== '') return false;
  if (!hosts.includes(url.hostname.toLowerCase())) return false;
  if (pathPattern && !pathPattern.test(url.pathname)) return false;
  return true;
}

export function ensureAllowedWallapopUrl(value, hosts, pathPattern = null) {
  if (typeof value !== 'string' || !isAllowedWallapopUrl(value, hosts, pathPattern)) {
    throw new Error(`URL de Wallapop no permitida: ${String(value).slice(0, 200)}`);
  }
  return value;
}

export function extractNextData(html) {
  if (typeof html !== 'string' || html.length === 0) {
    throw new Error('Wallapop devolvió una respuesta vacía');
  }
  const match = /<script[^>]*\bid=["']__NEXT_DATA__["'][^>]*>([\s\S]*?)<\/script>/i.exec(html);
  if (!match?.[1]) {
    throw new Error(
      'Wallapop no devolvió __NEXT_DATA__ (posible bloqueo, CAPTCHA o cambio de formato)',
    );
  }
  try {
    return JSON.parse(match[1]);
  } catch {
    throw new Error('El JSON SSR de Wallapop no es válido');
  }
}

function stripControlCharacters(value) {
  let result = '';
  for (const character of value) {
    const code = character.charCodeAt(0);
    if (code === 9 || code === 10 || code === 13 || (code >= 32 && code !== 127)) {
      result += character;
    }
  }
  return result;
}

function cleanText(value, maxLength, label) {
  if (typeof value !== 'string') throw new Error(`${label} no es texto`);
  const cleaned = stripControlCharacters(value).replace(/\r\n?/g, '\n').trim();
  if (cleaned.length === 0) throw new Error(`${label} está vacío`);
  if (cleaned.length > maxLength) {
    throw new Error(`${label} supera ${maxLength} caracteres`);
  }
  return cleaned;
}

function cleanOptionalDescription(value) {
  if (value === null || value === undefined) return '';
  if (typeof value !== 'string') return '';
  const cleaned = stripControlCharacters(value).replace(/\r\n?/g, '\n').trim();
  if (cleaned.length > MAX_DESCRIPTION_LENGTH) {
    throw new Error(`La descripción supera ${MAX_DESCRIPTION_LENGTH} caracteres`);
  }
  return cleaned;
}

function extractImageUrl(image) {
  if (typeof image === 'string') return image;
  if (!image || typeof image !== 'object') return null;
  const urls = image.urls ?? image.urls_by_size;
  const candidate =
    urls?.medium ?? urls?.big ?? urls?.small ?? image.url ?? image.src ?? image.pictureUrl ?? null;
  return typeof candidate === 'string' ? candidate : null;
}

function extractReserved(raw) {
  return (
    raw?.isReserved === true ||
    raw?.reserved === true ||
    raw?.is_reserved === true ||
    raw?.flags?.reserved === true
  );
}

function normalisePrice(raw) {
  const price = raw?.price;
  const amount = typeof price === 'object' && price !== null ? price.amount : price;
  const currency =
    typeof price === 'object' && price !== null && typeof price.currency === 'string'
      ? price.currency.toUpperCase()
      : 'EUR';
  const numeric = typeof amount === 'string' ? Number(amount) : amount;
  if (typeof numeric !== 'number' || !Number.isFinite(numeric)) {
    throw new Error('Precio de Wallapop inválido');
  }
  if (currency !== 'EUR') {
    throw new Error(`Moneda no soportada en Wallapop: ${currency}`);
  }
  const priceCents = Math.round(numeric * 100);
  if (!Number.isSafeInteger(priceCents) || priceCents <= 0 || priceCents > MAX_PRICE_CENTS) {
    throw new Error(`Precio de Wallapop fuera de rango: ${numeric}`);
  }
  return priceCents;
}

export function wallapopItemUrl(slug) {
  const url = `https://es.wallapop.com/item/${slug}`;
  if (!isAllowedWallapopUrl(url, WALLAPOP_PAGE_HOSTS, ITEM_PATH_PATTERN)) {
    throw new Error(`Slug de Wallapop inválido: ${slug}`);
  }
  const parsed = wallapopUrlSchema.safeParse(url);
  if (!parsed.success) throw new Error(`URL de Wallapop inválida: ${url}`);
  return url;
}

export function normaliseWallapopItem(raw) {
  if (!raw || typeof raw !== 'object') throw new Error('Artículo de Wallapop inválido');
  const wallapopId = typeof raw.id === 'string' ? raw.id.trim() : '';
  if (!/^[A-Za-z0-9]{6,40}$/.test(wallapopId) || wallapopId.length > MAX_ID_LENGTH) {
    throw new Error(`ID de Wallapop inválido: ${String(raw.id).slice(0, 60)}`);
  }

  const rawTitle = typeof raw.title === 'string' ? raw.title : raw.title?.original;
  const title = cleanText(rawTitle, MAX_TITLE_LENGTH, `Título de ${wallapopId}`).replace(
    /\s+/g,
    ' ',
  );
  if (title.length > MAX_TITLE_LENGTH) {
    throw new Error(`Título de ${wallapopId} supera ${MAX_TITLE_LENGTH} caracteres`);
  }

  const rawDescription =
    typeof raw.description === 'string' ? raw.description : raw.description?.original;
  const description = cleanOptionalDescription(rawDescription);

  const rawSlug = typeof raw.slug === 'string' ? raw.slug.trim() : '';
  const slug = isValidSlug(rawSlug) ? rawSlug : slugify(rawSlug);
  if (!slug) throw new Error(`Slug de Wallapop ausente o inválido en ${wallapopId}`);
  const wallapopUrl = wallapopItemUrl(slug);

  const rawImages = Array.isArray(raw.images) ? raw.images : [];
  const seenUrls = new Set();
  const seenIds = new Set();
  const images = [];
  for (const rawImage of rawImages) {
    const url = extractImageUrl(rawImage);
    if (!url) continue;
    ensureAllowedWallapopUrl(url, WALLAPOP_CDN_HOSTS);
    const imageId =
      rawImage && typeof rawImage === 'object' && typeof rawImage.id === 'string'
        ? rawImage.id.trim()
        : null;
    if (seenUrls.has(url) || (imageId && seenIds.has(imageId))) continue;
    seenUrls.add(url);
    if (imageId) seenIds.add(imageId);
    images.push({ id: imageId, url });
  }

  return {
    wallapopId,
    title,
    description,
    priceCents: normalisePrice(raw),
    categoryIdHint:
      raw.category_id !== undefined && raw.category_id !== null
        ? String(raw.category_id)
        : raw.categoryId !== undefined && raw.categoryId !== null
          ? String(raw.categoryId)
          : null,
    wallapopSlug: slug,
    wallapopUrl,
    availability: extractReserved(raw) ? 'reserved' : 'available',
    images: images.slice(0, MAX_PRODUCT_IMAGES),
    totalImageCount: images.length,
  };
}

export function extractProfileData(html) {
  const data = extractNextData(html);
  const pageProps = data?.props?.pageProps;
  if (!pageProps || typeof pageProps !== 'object') {
    throw new Error('La página de perfil de Wallapop no tiene pageProps');
  }
  const userId = typeof pageProps.user?.id === 'string' ? pageProps.user.id.trim() : '';
  if (!/^[A-Za-z0-9]{6,40}$/.test(userId)) {
    throw new Error('No se encontró el ID de usuario de Wallapop en el perfil');
  }
  const published = pageProps.publishedItems;
  if (!Array.isArray(published?.data)) {
    throw new Error('El perfil de Wallapop no contiene publishedItems.data');
  }
  const next =
    typeof published.meta?.next === 'string' && published.meta.next.length > 0
      ? published.meta.next
      : null;
  const publishedCount =
    typeof pageProps.userStats?.counters?.publish === 'number'
      ? pageProps.userStats.counters.publish
      : null;
  return { userId, rawItems: published.data, next, publishedCount };
}

export function parseProfilePage(html) {
  const data = extractProfileData(html);
  return {
    userId: data.userId,
    next: data.next,
    publishedCount: data.publishedCount,
    rawItems: data.rawItems,
    items: data.rawItems.map(normaliseWallapopItem),
  };
}

export function extractApiPage(json) {
  if (!json || typeof json !== 'object' || !Array.isArray(json.data)) {
    throw new Error('La respuesta paginada de Wallapop no tiene data');
  }
  const next =
    typeof json.meta?.next === 'string' && json.meta.next.length > 0 ? json.meta.next : null;
  return { next, rawItems: json.data };
}

export function parseApiPage(json) {
  const data = extractApiPage(json);
  return { ...data, items: data.rawItems.map(normaliseWallapopItem) };
}

export function parseItemPage(html) {
  const data = extractNextData(html);
  const item = data?.props?.pageProps?.item;
  if (!item || typeof item !== 'object') {
    throw new Error('La página del artículo de Wallapop no contiene item');
  }
  return item;
}

export function mergeItemPage(rawItem, itemPage) {
  if (!itemPage || typeof itemPage !== 'object') return rawItem;
  return {
    ...rawItem,
    title: rawItem.title ?? itemPage.title,
    description: rawItem.description ?? itemPage.description,
    category_id: rawItem.category_id ?? rawItem.categoryId ?? itemPage.taxonomies?.[0]?.id,
    slug: rawItem.slug ?? itemPage.slug,
    images:
      Array.isArray(rawItem.images) && rawItem.images.length > 0 ? rawItem.images : itemPage.images,
    price: rawItem.price ?? itemPage.price,
    flags: rawItem.flags ?? itemPage.flags,
  };
}

export function needsItemPage(rawItem) {
  const hasDescription =
    (typeof rawItem?.description === 'string' && rawItem.description.trim().length > 0) ||
    (typeof rawItem?.description?.original === 'string' &&
      rawItem.description.original.trim().length > 0);
  const hasImages = Array.isArray(rawItem?.images) && rawItem.images.length > 0;
  const hasPrice =
    rawItem?.price !== undefined &&
    rawItem?.price !== null &&
    (typeof rawItem.price !== 'object' || rawItem.price.amount !== undefined);
  return !hasDescription || !hasImages || !hasPrice;
}

function accentlessLower(value) {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase();
}

export function inferCategorySlug(item) {
  const title = accentlessLower(item.title);
  if (/\bllaveros?\b/.test(title)) return { slug: 'llaveros', reason: 'title' };
  if (/\bpendientes?\b/.test(title)) return { slug: 'pendientes', reason: 'title' };
  const text = accentlessLower(`${item.title}\n${item.description}`);
  if (/\bllaveros?\b/.test(text)) return { slug: 'llaveros', reason: 'description' };
  if (/\bpendientes?\b/.test(text)) return { slug: 'pendientes', reason: 'description' };
  return { slug: 'otros', reason: 'default' };
}

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export function validateOverrides(value, { categorySlugs = DEFAULT_CATEGORY_SLUGS } = {}) {
  if (!isPlainObject(value)) {
    throw new Error('El archivo de overrides debe ser un objeto JSON');
  }
  const topKeys = Object.keys(value);
  for (const key of topKeys) {
    if (key !== 'items') {
      throw new Error(`Clave no permitida en overrides: ${key}`);
    }
  }
  const items = value.items ?? {};
  if (!isPlainObject(items)) {
    throw new Error('overrides.items debe ser un objeto indexado por ID de Wallapop');
  }
  const allowedCategories = new Set(categorySlugs);
  const allowedAvailabilities = new Set(AVAILABILITIES);
  const result = new Map();
  for (const [wallapopId, override] of Object.entries(items)) {
    if (!/^[A-Za-z0-9]{6,40}$/.test(wallapopId)) {
      throw new Error(`ID de Wallapop inválido en overrides: ${wallapopId}`);
    }
    if (!isPlainObject(override)) {
      throw new Error(`Override inválido para ${wallapopId}`);
    }
    for (const key of Object.keys(override)) {
      if (!OVERRIDE_KEYS.includes(key)) {
        throw new Error(`Clave "${key}" no permitida en override de ${wallapopId}`);
      }
    }
    const cleaned = {};
    if ('categorySlug' in override) {
      if (
        typeof override.categorySlug !== 'string' ||
        !allowedCategories.has(override.categorySlug)
      ) {
        throw new Error(
          `Categoría inválida en override de ${wallapopId}: ${String(override.categorySlug)} (usa: ${categorySlugs.join(', ')})`,
        );
      }
      cleaned.categorySlug = override.categorySlug;
    }
    if ('availability' in override) {
      if (
        typeof override.availability !== 'string' ||
        !allowedAvailabilities.has(override.availability)
      ) {
        throw new Error(
          `Disponibilidad inválida en override de ${wallapopId}: ${String(override.availability)}`,
        );
      }
      cleaned.availability = override.availability;
    }
    if ('isFeatured' in override) {
      if (typeof override.isFeatured !== 'boolean') {
        throw new Error(`isFeatured debe ser booleano en override de ${wallapopId}`);
      }
      cleaned.isFeatured = override.isFeatured;
    }
    if ('exclude' in override) {
      if (typeof override.exclude !== 'boolean') {
        throw new Error(`exclude debe ser booleano en override de ${wallapopId}`);
      }
      cleaned.exclude = override.exclude;
    }
    if ('altText' in override) {
      if (typeof override.altText !== 'string' || override.altText.trim().length === 0) {
        throw new Error(`altText debe ser texto no vacío en override de ${wallapopId}`);
      }
      const altText = override.altText.trim();
      if (altText.length > MAX_ALT_LENGTH) {
        throw new Error(`altText supera ${MAX_ALT_LENGTH} caracteres en override de ${wallapopId}`);
      }
      cleaned.altText = altText;
    }
    result.set(wallapopId, cleaned);
  }
  return result;
}

export function deterministicUuid(seed) {
  const hex = createHash('sha256').update(String(seed)).digest('hex').slice(0, 32);
  const chars = hex.split('');
  chars[12] = '4';
  chars[16] = '8';
  return `${chars.slice(0, 8).join('')}-${chars.slice(8, 12).join('')}-${chars.slice(12, 16).join('')}-${chars.slice(16, 20).join('')}-${chars.slice(20, 32).join('')}`;
}

function categoryLookup(categoriesBySlug) {
  if (categoriesBySlug instanceof Map) {
    return (slug) => categoriesBySlug.get(slug) ?? null;
  }
  if (isPlainObject(categoriesBySlug)) {
    return (slug) => categoriesBySlug[slug] ?? null;
  }
  throw new Error('categoriesBySlug debe ser un Map u objeto');
}

function altTextFor(title, baseAlt, position) {
  const base = baseAlt ?? title;
  const suffix = ` (foto ${position + 1})`;
  const trimmedBase = base.slice(0, Math.max(1, MAX_ALT_LENGTH - suffix.length));
  return `${trimmedBase}${suffix}`;
}

export function prepareCatalog(
  items,
  overrides,
  { categoriesBySlug, now = new Date().toISOString() } = {},
) {
  if (!Array.isArray(items)) throw new Error('items debe ser un array');
  const lookup = categoryLookup(categoriesBySlug);
  const overrideMap =
    overrides instanceof Map ? overrides : new Map(Object.entries(overrides ?? {}));
  const takenSlugs = new Set();
  const products = [];
  const excluded = [];
  const mapping = [];
  const warnings = [];
  const usedOverrideIds = new Set();

  const sorted = [...items].sort((a, b) => a.wallapopId.localeCompare(b.wallapopId));
  for (const item of sorted) {
    const override = overrideMap.get(item.wallapopId);
    if (override) usedOverrideIds.add(item.wallapopId);
    if (override?.exclude) {
      excluded.push({ wallapopId: item.wallapopId, title: item.title });
      mapping.push({
        wallapopId: item.wallapopId,
        title: item.title,
        categorySlug: null,
        availability: null,
        isFeatured: false,
        excluded: true,
        overrideApplied: true,
        imageCount: 0,
      });
      continue;
    }
    const inferred = inferCategorySlug(item);
    const categorySlug = override?.categorySlug ?? inferred.slug;
    const categoryReason = override?.categorySlug ? 'override' : inferred.reason;
    const category = lookup(categorySlug);
    if (!category) {
      throw new Error(
        `La categoría "${categorySlug}" no existe en la base local (artículo ${item.wallapopId})`,
      );
    }
    if (!Array.isArray(item.images) || item.images.length === 0) {
      throw new Error(`El artículo ${item.wallapopId} no tiene imágenes`);
    }
    const slug = uniqueSlug(item.wallapopSlug, takenSlugs);
    takenSlugs.add(slug);
    const productId = deterministicUuid(`wallapop:product:${item.wallapopId}`);
    const availability = override?.availability ?? item.availability;
    const isFeatured = override?.isFeatured ?? false;
    const images = item.images.slice(0, MAX_PRODUCT_IMAGES).map((image, position) => {
      const imageId = deterministicUuid(
        `wallapop:image:${item.wallapopId}:${position}:${image.id ?? image.url}`,
      );
      return {
        id: imageId,
        baseKey: productImageBaseKey(productId, imageId),
        altText: altTextFor(item.title, override?.altText, position),
        position,
        sourceUrl: image.url,
        sourceImageId: image.id,
      };
    });
    if ((item.totalImageCount ?? item.images.length) > MAX_PRODUCT_IMAGES) {
      warnings.push(
        `${item.wallapopId} tiene ${item.totalImageCount ?? item.images.length} imágenes; se importan las primeras ${MAX_PRODUCT_IMAGES}.`,
      );
    }
    const product = {
      id: productId,
      slug,
      title: item.title,
      description: item.description,
      priceCents: item.priceCents,
      currency: 'EUR',
      categoryId: category.id,
      categorySlug,
      status: 'published',
      availability,
      isFeatured,
      wallapopId: item.wallapopId,
      wallapopUrl: item.wallapopUrl,
      instagramUrl: null,
      materials: null,
      dimensions: null,
      care: null,
      publishedAt: now,
      soldAt: null,
      createdAt: now,
      updatedAt: now,
      images,
    };
    products.push(product);
    mapping.push({
      wallapopId: item.wallapopId,
      title: item.title,
      slug,
      wallapopUrl: item.wallapopUrl,
      priceCents: item.priceCents,
      categorySlug,
      categoryReason,
      availability,
      isFeatured,
      excluded: false,
      overrideApplied: Boolean(override),
      imageCount: images.length,
      totalImageCount: item.totalImageCount ?? item.images.length,
    });
  }

  const unknownOverrideIds = [...overrideMap.keys()].filter((id) => !usedOverrideIds.has(id));
  for (const id of unknownOverrideIds) {
    warnings.push(`Override para ID no encontrado en el perfil: ${id}`);
  }

  return { products, excluded, mapping, warnings, unknownOverrideIds };
}
