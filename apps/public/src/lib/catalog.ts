import {
  type Availability,
  type SiteSnapshot,
  type SnapshotCategory,
  type SnapshotContentImage,
  type SnapshotProduct,
  type SnapshotProductImage,
  selectHomeFeatured,
  selectRelatedProducts,
  sortProductsForCatalog,
} from '@atelier/shared';
import { STATUS_VIEWS } from './site.ts';

export function categoryBySlug(snapshot: SiteSnapshot, slug: string): SnapshotCategory | undefined {
  return snapshot.categories.find((category) => category.slug === slug);
}

export function categoryById(snapshot: SiteSnapshot, id: string): SnapshotCategory | undefined {
  return snapshot.categories.find((category) => category.id === id);
}

export function availabilityForEstado(estado: string): Availability | null {
  return STATUS_VIEWS.find((view) => view.slug === estado)?.availability ?? null;
}

export function estadoForAvailability(availability: Availability): string {
  return STATUS_VIEWS.find((view) => view.availability === availability)?.slug ?? 'disponibles';
}

export function filterProducts(
  snapshot: SiteSnapshot,
  filters: { categorySlug?: string; estado?: string },
): SnapshotProduct[] {
  const category = filters.categorySlug
    ? categoryBySlug(snapshot, filters.categorySlug)
    : undefined;
  if (filters.categorySlug && !category) return [];
  const availability = filters.estado ? availabilityForEstado(filters.estado) : null;
  if (filters.estado && !availability) return [];

  const filtered = snapshot.products.filter((product) => {
    if (category && product.categoryId !== category.id) return false;
    if (availability && product.availability !== availability) return false;
    return true;
  });
  return sortProductsForCatalog(filtered);
}

export function filterHref(filters: { categorySlug?: string; estado?: string }): string {
  const { categorySlug, estado } = filters;
  if (categorySlug && estado) return `/coleccion/categoria/${categorySlug}/${estado}/`;
  if (categorySlug) return `/coleccion/categoria/${categorySlug}/`;
  if (estado) return `/coleccion/estado/${estado}/`;
  return '/coleccion/';
}

export function coverImage(product: SnapshotProduct): SnapshotProductImage | undefined {
  return [...product.images].sort((a, b) => a.position - b.position)[0];
}

export function homeFeaturedProducts(snapshot: SiteSnapshot): SnapshotProduct[] {
  return selectHomeFeatured(snapshot.products, 6);
}

export function relatedProducts(
  snapshot: SiteSnapshot,
  product: SnapshotProduct,
): SnapshotProduct[] {
  return selectRelatedProducts(snapshot.products, product, 4);
}

export interface HeroVisual {
  baseKey: string;
  format: ImageFormatLike;
  variantWidths: number[];
  width: number | null;
  height: number | null;
  altText: string;
}

type ImageFormatLike = SnapshotContentImage['format'];

function fromContentImage(image: SnapshotContentImage): HeroVisual {
  return {
    baseKey: image.baseKey,
    format: image.format,
    variantWidths: image.variantWidths,
    width: image.width,
    height: image.height,
    altText: image.altText,
  };
}

function fromProductImage(image: SnapshotProductImage, altFallback: string): HeroVisual {
  return {
    baseKey: image.baseKey,
    format: image.format,
    variantWidths: image.variantWidths,
    width: image.width,
    height: image.height,
    altText: image.altText || altFallback,
  };
}

function newestFirst(products: SnapshotProduct[]): SnapshotProduct[] {
  return [...products].sort((a, b) => {
    const aTime = Date.parse(a.publishedAt ?? a.createdAt);
    const bTime = Date.parse(b.publishedAt ?? b.createdAt);
    return (Number.isNaN(bTime) ? 0 : bTime) - (Number.isNaN(aTime) ? 0 : aTime);
  });
}

export function selectHeroVisual(snapshot: SiteSnapshot): HeroVisual | null {
  const heroImage = snapshot.content.hero.imageId
    ? snapshot.contentImages.find((image) => image.id === snapshot.content.hero.imageId)
    : undefined;
  if (heroImage) return fromContentImage(heroImage);

  const available = snapshot.products.filter((product) => product.availability === 'available');
  const featured = newestFirst(available.filter((product) => product.isFeatured))[0];
  const newest = newestFirst(available)[0];
  const product = featured ?? newest;
  if (!product) return null;
  const cover = coverImage(product);
  return cover ? fromProductImage(cover, product.title) : null;
}

export function categoryCounts(snapshot: SiteSnapshot): Map<string, number> {
  const counts = new Map<string, number>();
  for (const product of snapshot.products) {
    counts.set(product.categoryId, (counts.get(product.categoryId) ?? 0) + 1);
  }
  return counts;
}
