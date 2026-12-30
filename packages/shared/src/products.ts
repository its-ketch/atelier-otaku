import { availabilityRank, type SnapshotProduct } from './snapshot.ts';

type CatalogProduct = Pick<
  SnapshotProduct,
  'id' | 'title' | 'categoryId' | 'availability' | 'isFeatured' | 'publishedAt' | 'createdAt'
>;

function timeOf(product: CatalogProduct): number {
  const value = product.publishedAt ?? product.createdAt;
  const time = Date.parse(value);
  return Number.isNaN(time) ? 0 : time;
}

function newestFirst(a: CatalogProduct, b: CatalogProduct): number {
  const diff = timeOf(b) - timeOf(a);
  if (diff !== 0) return diff;
  const titleDiff = a.title.localeCompare(b.title, 'es');
  if (titleDiff !== 0) return titleDiff;
  return a.id.localeCompare(b.id);
}

export function sortProductsForCatalog<T extends CatalogProduct>(products: readonly T[]): T[] {
  return [...products].sort((a, b) => {
    const availabilityDiff = availabilityRank(a.availability) - availabilityRank(b.availability);
    if (availabilityDiff !== 0) return availabilityDiff;
    if (a.availability === 'available' && a.isFeatured !== b.isFeatured) {
      return Number(b.isFeatured) - Number(a.isFeatured);
    }
    return newestFirst(a, b);
  });
}

export function selectHomeFeatured<T extends CatalogProduct>(products: readonly T[], max = 6): T[] {
  const published = products.filter((product) => product.availability !== 'sold');
  const available = published.filter((product) => product.availability === 'available');
  const featuredAvailable = available.filter((product) => product.isFeatured).sort(newestFirst);
  const featuredReserved = published
    .filter((product) => product.availability === 'reserved' && product.isFeatured)
    .sort(newestFirst);
  const remainingAvailable = available.filter((product) => !product.isFeatured).sort(newestFirst);

  const result: T[] = [...featuredAvailable];
  const minimum = Math.min(3, available.length);
  let remainingIndex = 0;
  while (result.length < minimum && remainingIndex < remainingAvailable.length) {
    const candidate = remainingAvailable[remainingIndex];
    remainingIndex += 1;
    if (candidate) result.push(candidate);
  }
  for (const candidate of featuredReserved) {
    if (!result.some((product) => product.id === candidate.id)) result.push(candidate);
  }
  while (result.length < max && remainingIndex < remainingAvailable.length) {
    const candidate = remainingAvailable[remainingIndex];
    remainingIndex += 1;
    if (candidate) result.push(candidate);
  }
  return result.slice(0, max);
}

export function selectRelatedProducts<T extends CatalogProduct>(
  products: readonly T[],
  current: Pick<CatalogProduct, 'id' | 'categoryId'>,
  limit = 4,
): T[] {
  return products
    .filter(
      (product) =>
        product.id !== current.id &&
        product.categoryId === current.categoryId &&
        product.availability === 'available',
    )
    .sort(newestFirst)
    .slice(0, limit);
}

export function isPublicCatalogProduct(product: { availability?: string }): boolean {
  return (
    product.availability === 'available' ||
    product.availability === 'reserved' ||
    product.availability === 'sold'
  );
}
