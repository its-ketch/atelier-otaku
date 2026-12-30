import { MAX_PRODUCT_IMAGES } from './constants.ts';
import { isValidSlug, slugify } from './slug.ts';
import { wallapopUrlSchema } from './urls.ts';
import { z } from './zod.ts';

export const WALLAPOP_PAGE_HOSTS = ['es.wallapop.com'] as const;
export const WALLAPOP_API_HOSTS = ['api.wallapop.com'] as const;
export const WALLAPOP_CDN_HOSTS = ['cdn.wallapop.com'] as const;
export const ITEM_PATH_PATTERN = /^\/item\/[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const USER_ITEMS_PATH_PATTERN = /^\/api\/v3\/users\/[A-Za-z0-9]+\/items$/;

const MAX_ID_LENGTH = 40;
const MAX_TITLE_LENGTH = 140;
const MAX_DESCRIPTION_LENGTH = 5000;
const MAX_PRICE_CENTS = 100_000_000;

type UnknownRecord = Record<string, unknown>;

function isRecord(value: unknown): value is UnknownRecord {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export function isAllowedWallapopUrl(
  value: unknown,
  hosts: readonly string[],
  pathPattern: RegExp | null = null,
): value is string {
  if (typeof value !== 'string') return false;
  let url: URL;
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

export function ensureAllowedWallapopUrl(
  value: unknown,
  hosts: readonly string[],
  pathPattern: RegExp | null = null,
): string {
  if (typeof value !== 'string' || !isAllowedWallapopUrl(value, hosts, pathPattern)) {
    throw new Error(`URL de Wallapop no permitida: ${String(value).slice(0, 200)}`);
  }
  return value;
}

export function isAllowedWallapopItemUrl(value: unknown): value is string {
  if (!isAllowedWallapopUrl(value, WALLAPOP_PAGE_HOSTS, ITEM_PATH_PATTERN)) return false;
  const url = new URL(value);
  return url.search === '' && url.hash === '';
}

export function isAllowedWallapopImageUrl(value: unknown): value is string {
  return isAllowedWallapopUrl(value, WALLAPOP_CDN_HOSTS);
}

export const wallapopItemUrlSchema = z
  .string()
  .trim()
  .min(1)
  .max(500)
  .refine((value) => isAllowedWallapopItemUrl(value), {
    message: 'Debe ser una URL HTTPS válida de un anuncio de Wallapop',
  });

export const wallapopImageUrlSchema = z
  .string()
  .trim()
  .min(1)
  .max(1000)
  .refine((value) => isAllowedWallapopImageUrl(value), {
    message: 'Debe ser una URL HTTPS válida del CDN de Wallapop',
  });

export function extractNextData(html: unknown): UnknownRecord {
  if (typeof html !== 'string' || html.length === 0) {
    throw new Error('Wallapop devolvió una respuesta vacía');
  }
  const match = /<script[^>]*\bid=["']__NEXT_DATA__["'][^>]*>([\s\S]*?)<\/script>/i.exec(html);
  if (!match?.[1]) {
    throw new Error(
      'Wallapop no devolvió __NEXT_DATA__ (posible bloqueo, CAPTCHA o cambio de formato)',
    );
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(match[1]);
  } catch {
    throw new Error('El JSON SSR de Wallapop no es válido');
  }
  if (!isRecord(parsed)) throw new Error('El JSON SSR de Wallapop no es válido');
  return parsed;
}

function stripControlCharacters(value: string): string {
  let result = '';
  for (const character of value) {
    const code = character.charCodeAt(0);
    if (code === 9 || code === 10 || code === 13 || (code >= 32 && code !== 127)) {
      result += character;
    }
  }
  return result;
}

function cleanText(value: unknown, maxLength: number, label: string): string {
  if (typeof value !== 'string') throw new Error(`${label} no es texto`);
  const cleaned = stripControlCharacters(value).replace(/\r\n?/g, '\n').trim();
  if (cleaned.length === 0) throw new Error(`${label} está vacío`);
  if (cleaned.length > maxLength) {
    throw new Error(`${label} supera ${maxLength} caracteres`);
  }
  return cleaned;
}

function cleanOptionalDescription(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (typeof value !== 'string') return '';
  const cleaned = stripControlCharacters(value).replace(/\r\n?/g, '\n').trim();
  if (cleaned.length > MAX_DESCRIPTION_LENGTH) {
    throw new Error(`La descripción supera ${MAX_DESCRIPTION_LENGTH} caracteres`);
  }
  return cleaned;
}

function extractImageUrl(image: unknown): string | null {
  if (typeof image === 'string') return image;
  if (!isRecord(image)) return null;
  const urls = isRecord(image.urls)
    ? image.urls
    : isRecord(image.urls_by_size)
      ? image.urls_by_size
      : null;
  const candidate =
    urls?.medium ?? urls?.big ?? urls?.small ?? image.url ?? image.src ?? image.pictureUrl ?? null;
  return typeof candidate === 'string' ? candidate : null;
}

function extractReserved(raw: UnknownRecord): boolean {
  return (
    raw.isReserved === true ||
    raw.reserved === true ||
    raw.is_reserved === true ||
    (isRecord(raw.flags) && raw.flags.reserved === true)
  );
}

function normalisePrice(raw: UnknownRecord): number {
  const price = raw.price;
  const priceRecord = isRecord(price) ? price : null;
  const cash = priceRecord && isRecord(priceRecord.cash) ? priceRecord.cash : null;
  const amount = cash ? cash.amount : priceRecord ? priceRecord.amount : price;
  const currencySource = cash ?? priceRecord;
  const currency =
    currencySource && typeof currencySource.currency === 'string'
      ? currencySource.currency.toUpperCase()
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

export function wallapopItemUrl(slug: string): string {
  const url = `https://es.wallapop.com/item/${slug}`;
  if (!isAllowedWallapopUrl(url, WALLAPOP_PAGE_HOSTS, ITEM_PATH_PATTERN)) {
    throw new Error(`Slug de Wallapop inválido: ${slug}`);
  }
  const parsed = wallapopUrlSchema.safeParse(url);
  if (!parsed.success) throw new Error(`URL de Wallapop inválida: ${url}`);
  return url;
}

export interface WallapopImage {
  id: string | null;
  url: string;
}

export interface NormalisedWallapopItem {
  wallapopId: string;
  title: string;
  description: string;
  priceCents: number;
  categoryIdHint: string | null;
  wallapopSlug: string;
  wallapopUrl: string;
  availability: 'available' | 'reserved';
  images: WallapopImage[];
  totalImageCount: number;
}

export function normaliseWallapopItem(raw: unknown): NormalisedWallapopItem {
  if (!isRecord(raw)) throw new Error('Artículo de Wallapop inválido');
  const wallapopId = typeof raw.id === 'string' ? raw.id.trim() : '';
  if (!/^[A-Za-z0-9]{6,40}$/.test(wallapopId) || wallapopId.length > MAX_ID_LENGTH) {
    throw new Error(`ID de Wallapop inválido: ${String(raw.id).slice(0, 60)}`);
  }

  const rawTitle =
    typeof raw.title === 'string'
      ? raw.title
      : isRecord(raw.title) && typeof raw.title.original === 'string'
        ? raw.title.original
        : undefined;
  const title = cleanText(rawTitle, MAX_TITLE_LENGTH, `Título de ${wallapopId}`).replace(
    /\s+/g,
    ' ',
  );
  if (title.length > MAX_TITLE_LENGTH) {
    throw new Error(`Título de ${wallapopId} supera ${MAX_TITLE_LENGTH} caracteres`);
  }

  const rawDescription =
    typeof raw.description === 'string'
      ? raw.description
      : isRecord(raw.description) && typeof raw.description.original === 'string'
        ? raw.description.original
        : undefined;
  const description = cleanOptionalDescription(rawDescription);

  const rawSlug = typeof raw.slug === 'string' ? raw.slug.trim() : '';
  const slug = isValidSlug(rawSlug) ? rawSlug : slugify(rawSlug);
  if (!slug) throw new Error(`Slug de Wallapop ausente o inválido en ${wallapopId}`);
  const wallapopUrl = wallapopItemUrl(slug);

  const rawImages = Array.isArray(raw.images) ? raw.images : [];
  const seenUrls = new Set<string>();
  const seenIds = new Set<string>();
  const images: WallapopImage[] = [];
  for (const rawImage of rawImages) {
    const url = extractImageUrl(rawImage);
    if (!url) continue;
    ensureAllowedWallapopUrl(url, WALLAPOP_CDN_HOSTS);
    const imageId =
      isRecord(rawImage) && typeof rawImage.id === 'string' ? rawImage.id.trim() : null;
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

export interface ProfileData {
  userId: string;
  rawItems: unknown[];
  next: string | null;
  publishedCount: number | null;
}

export function extractProfileData(html: unknown): ProfileData {
  const data = extractNextData(html);
  const props = data.props;
  const pageProps = isRecord(props) ? props.pageProps : undefined;
  if (!isRecord(pageProps)) {
    throw new Error('La página de perfil de Wallapop no tiene pageProps');
  }
  const user = pageProps.user;
  const userId = isRecord(user) && typeof user.id === 'string' ? user.id.trim() : '';
  if (!/^[A-Za-z0-9]{6,40}$/.test(userId)) {
    throw new Error('No se encontró el ID de usuario de Wallapop en el perfil');
  }
  const published = pageProps.publishedItems;
  if (!isRecord(published) || !Array.isArray(published.data)) {
    throw new Error('El perfil de Wallapop no contiene publishedItems.data');
  }
  const meta = published.meta;
  const next =
    isRecord(meta) && typeof meta.next === 'string' && meta.next.length > 0 ? meta.next : null;
  const userStats = pageProps.userStats;
  const counters = isRecord(userStats) ? userStats.counters : undefined;
  const publishedCount =
    isRecord(counters) && typeof counters.publish === 'number' ? counters.publish : null;
  return { userId, rawItems: published.data, next, publishedCount };
}

export function parseProfilePage(html: unknown) {
  const data = extractProfileData(html);
  return {
    userId: data.userId,
    next: data.next,
    publishedCount: data.publishedCount,
    rawItems: data.rawItems,
    items: data.rawItems.map(normaliseWallapopItem),
  };
}

export function extractApiPage(json: unknown) {
  if (!isRecord(json) || !Array.isArray(json.data)) {
    throw new Error('La respuesta paginada de Wallapop no tiene data');
  }
  const meta = json.meta;
  const next =
    isRecord(meta) && typeof meta.next === 'string' && meta.next.length > 0 ? meta.next : null;
  return { next, rawItems: json.data };
}

export function parseApiPage(json: unknown) {
  const data = extractApiPage(json);
  return { ...data, items: data.rawItems.map(normaliseWallapopItem) };
}

export function parseItemPage(html: unknown): UnknownRecord {
  const data = extractNextData(html);
  const props = data.props;
  const pageProps = isRecord(props) ? props.pageProps : undefined;
  const item = isRecord(pageProps) ? pageProps.item : undefined;
  if (!isRecord(item)) {
    throw new Error('La página del artículo de Wallapop no contiene item');
  }
  return item;
}

export function mergeItemPage(rawItem: UnknownRecord, itemPage: unknown): UnknownRecord {
  if (!isRecord(itemPage)) return rawItem;
  const taxonomies = Array.isArray(itemPage.taxonomies) ? itemPage.taxonomies : [];
  const firstTaxonomy = isRecord(taxonomies[0]) ? taxonomies[0] : null;
  return {
    ...rawItem,
    title: rawItem.title ?? itemPage.title,
    description: rawItem.description ?? itemPage.description,
    category_id: rawItem.category_id ?? rawItem.categoryId ?? firstTaxonomy?.id,
    slug: rawItem.slug ?? itemPage.slug,
    images:
      Array.isArray(rawItem.images) && rawItem.images.length > 0 ? rawItem.images : itemPage.images,
    price: rawItem.price ?? itemPage.price,
    flags: rawItem.flags ?? itemPage.flags,
  };
}

export function needsItemPage(rawItem: unknown): boolean {
  if (!isRecord(rawItem)) return true;
  const description = rawItem.description;
  const hasDescription =
    (typeof description === 'string' && description.trim().length > 0) ||
    (isRecord(description) &&
      typeof description.original === 'string' &&
      description.original.trim().length > 0);
  const hasImages = Array.isArray(rawItem.images) && rawItem.images.length > 0;
  const price = rawItem.price;
  const hasPrice =
    price !== undefined &&
    price !== null &&
    (typeof price !== 'object' || (isRecord(price) && price.amount !== undefined));
  return !hasDescription || !hasImages || !hasPrice;
}

function accentlessLower(value: unknown): string {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase();
}

export function inferCategorySlug(item: { title: unknown; description?: unknown }): {
  slug: string;
  reason: 'title' | 'description' | 'default';
} {
  const title = accentlessLower(item.title);
  if (/\bllaveros?\b/.test(title)) return { slug: 'llaveros', reason: 'title' };
  if (/\bpendientes?\b/.test(title)) return { slug: 'pendientes', reason: 'title' };
  const text = accentlessLower(`${String(item.title ?? '')}\n${String(item.description ?? '')}`);
  if (/\bllaveros?\b/.test(text)) return { slug: 'llaveros', reason: 'description' };
  if (/\bpendientes?\b/.test(text)) return { slug: 'pendientes', reason: 'description' };
  return { slug: 'otros', reason: 'default' };
}

export interface WallapopPreview {
  wallapopUrl: string;
  title: string;
  description: string;
  priceCents: number;
  categoryHintSlug: string;
  images: WallapopImage[];
}

export function parseWallapopItemPreview(html: unknown, url: string): WallapopPreview {
  if (!isAllowedWallapopItemUrl(url)) {
    throw new Error('URL de anuncio de Wallapop no permitida');
  }
  const slug = new URL(url).pathname.slice('/item/'.length);
  const item = parseItemPage(html);
  const itemWithSlug: UnknownRecord =
    typeof item.slug === 'string' && item.slug.trim().length > 0 ? item : { ...item, slug };
  const normalised = normaliseWallapopItem(itemWithSlug);
  const hint = inferCategorySlug({ title: normalised.title, description: normalised.description });
  return {
    wallapopUrl: normalised.wallapopUrl,
    title: normalised.title,
    description: normalised.description,
    priceCents: normalised.priceCents,
    categoryHintSlug: hint.slug,
    images: normalised.images.slice(0, MAX_PRODUCT_IMAGES),
  };
}
