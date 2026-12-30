import { createHash } from 'node:crypto';
import { AVAILABILITIES, MAX_PRODUCT_IMAGES } from '../../packages/shared/src/constants.ts';
import { productImageBaseKey } from '../../packages/shared/src/images.ts';
import { uniqueSlug } from '../../packages/shared/src/slug.ts';
import {
  ensureAllowedWallapopUrl,
  extractApiPage,
  extractNextData,
  extractProfileData,
  ITEM_PATH_PATTERN,
  inferCategorySlug,
  isAllowedWallapopUrl,
  mergeItemPage,
  needsItemPage,
  normaliseWallapopItem,
  parseApiPage,
  parseItemPage,
  parseProfilePage,
  USER_ITEMS_PATH_PATTERN,
  WALLAPOP_API_HOSTS,
  WALLAPOP_CDN_HOSTS,
  WALLAPOP_PAGE_HOSTS,
  wallapopItemUrl,
} from '../../packages/shared/src/wallapop.ts';

export {
  ensureAllowedWallapopUrl,
  extractApiPage,
  extractNextData,
  extractProfileData,
  ITEM_PATH_PATTERN,
  inferCategorySlug,
  isAllowedWallapopUrl,
  mergeItemPage,
  needsItemPage,
  normaliseWallapopItem,
  parseApiPage,
  parseItemPage,
  parseProfilePage,
  USER_ITEMS_PATH_PATTERN,
  WALLAPOP_API_HOSTS,
  WALLAPOP_CDN_HOSTS,
  WALLAPOP_PAGE_HOSTS,
  wallapopItemUrl,
};

export const PROFILE_URL = 'https://es.wallapop.com/user/atelierotaku-460902760';
export const DEFAULT_CATEGORY_SLUGS = ['pendientes', 'llaveros', 'otros'];
export const USER_AGENT = 'AtelierOtakuSiteLocalSeed/1.0 (one-time local catalog import)';
export const OVERRIDE_KEYS = ['categorySlug', 'availability', 'isFeatured', 'exclude', 'altText'];

const MAX_ALT_LENGTH = 300;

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
