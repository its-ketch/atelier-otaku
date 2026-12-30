import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import {
  contentImageBaseKey,
  createSnapshot,
  imageExtension,
  imageVariantKey,
  productImageBaseKey,
  snapshotPayloadSchema,
} from '../../packages/shared/src/index.ts';

const repoRoot = fileURLToPath(new URL('../../', import.meta.url));

export const FIXTURES_PATH = `${repoRoot}data/fixtures/fixtures.json`;
export const FIXTURE_SNAPSHOT_PATH = `${repoRoot}data/fixtures/snapshot.json`;
export const FIXTURE_MEDIA_DIR = `${repoRoot}data/fixtures/media/`;
export const FIXTURE_SNAPSHOT_PUBLISHED_AT = '2026-12-14T10:00:00.000Z';

export async function loadFixtures() {
  const raw = await readFile(FIXTURES_PATH, 'utf8');
  return JSON.parse(raw);
}

export function buildFixtureSnapshotPayload(fixtures) {
  const categoryBySlug = new Map(fixtures.categories.map((category) => [category.slug, category]));

  const products = fixtures.products
    .filter((product) => product.status === 'published')
    .map((product) => {
      const category = categoryBySlug.get(product.categorySlug);
      if (!category) {
        throw new Error(`Unknown category ${product.categorySlug} for product ${product.id}`);
      }
      return {
        id: product.id,
        slug: product.slug,
        title: product.title,
        description: product.description,
        priceCents: product.priceCents,
        currency: 'EUR',
        categoryId: category.id,
        availability: product.availability,
        isFeatured: product.isFeatured,
        wallapopUrl: product.wallapopUrl,
        instagramUrl: product.instagramUrl,
        materials: product.materials,
        dimensions: product.dimensions,
        care: product.care,
        publishedAt: product.publishedAt,
        soldAt: product.soldAt,
        createdAt: product.createdAt,
        updatedAt: product.updatedAt,
        images: product.images.map((image) => ({
          id: image.id,
          baseKey: productImageBaseKey(product.id, image.id),
          altText: image.altText,
          format: image.format,
          variantWidths: image.variantWidths,
          width: image.width,
          height: image.height,
          position: image.position,
          createdAt: product.createdAt,
        })),
      };
    });

  return snapshotPayloadSchema.parse({
    schemaVersion: 1,
    categories: fixtures.categories,
    products,
    content: {
      hero: fixtures.siteContent.hero,
      about: fixtures.siteContent.about,
      commission: fixtures.siteContent.commission,
      socialLinks: fixtures.siteContent.social_links,
      announcement: fixtures.siteContent.announcement,
    },
    contentImages: fixtures.contentImages.map((image) => ({
      id: image.id,
      baseKey: contentImageBaseKey(image.id),
      altText: image.altText,
      format: image.format,
      variantWidths: image.variantWidths,
      width: image.width,
      height: image.height,
      createdAt: image.createdAt,
    })),
  });
}

export async function buildFixtureSnapshot(fixtures) {
  const payload = buildFixtureSnapshotPayload(fixtures);
  return createSnapshot(payload, FIXTURE_SNAPSHOT_PUBLISHED_AT);
}

export function listFixtureMedia(fixtures) {
  const items = [];
  const contentTypeFor = (format) => (format === 'webp' ? 'image/webp' : 'image/jpeg');

  for (const product of fixtures.products) {
    for (const image of product.images) {
      const baseKey = productImageBaseKey(product.id, image.id);
      for (const width of image.variantWidths) {
        const key = imageVariantKey(baseKey, width, image.format);
        items.push({
          key,
          filePath: `${FIXTURE_MEDIA_DIR}products/${image.id}/${width}.${imageExtension(image.format)}`,
          contentType: contentTypeFor(image.format),
        });
      }
    }
  }

  for (const image of fixtures.contentImages) {
    const baseKey = contentImageBaseKey(image.id);
    for (const width of image.variantWidths) {
      const key = imageVariantKey(baseKey, width, image.format);
      items.push({
        key,
        filePath: `${FIXTURE_MEDIA_DIR}content/${image.id}/${width}.${imageExtension(image.format)}`,
        contentType: contentTypeFor(image.format),
      });
    }
  }

  return items;
}
