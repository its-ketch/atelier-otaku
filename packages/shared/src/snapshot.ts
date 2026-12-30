import {
  AVAILABILITIES,
  type Availability,
  IMAGE_FORMATS,
  MAX_IMAGE_VARIANTS,
  MAX_PRODUCT_IMAGES,
  SNAPSHOT_SCHEMA_VERSION,
} from './constants.ts';
import { siteContentSchema } from './content.ts';
import { isValidSlug } from './slug.ts';
import { instagramUrlSchema, wallapopUrlSchema } from './urls.ts';
import { z } from './zod.ts';

const timestampSchema = z
  .string()
  .min(1)
  .max(40)
  .refine((value) => !Number.isNaN(Date.parse(value)), { message: 'Invalid timestamp' });

const optionalTimestampSchema = timestampSchema.nullable();
const optionalTextSchema = (max: number) => z.string().max(max).nullable();

export const imageFormatSchema = z.enum(IMAGE_FORMATS);

export const variantWidthsSchema = z
  .array(z.number().int().positive().max(20000))
  .min(1)
  .max(MAX_IMAGE_VARIANTS)
  .refine((widths) => new Set(widths).size === widths.length, {
    message: 'Variant widths must be unique',
  })
  .refine(
    (widths) => widths.every((width, index) => index === 0 || width > (widths[index - 1] ?? 0)),
    { message: 'Variant widths must be ascending' },
  );

const baseImageSchema = z.object({
  id: z.uuid(),
  altText: z.string().max(300),
  format: imageFormatSchema,
  variantWidths: variantWidthsSchema,
  width: z.number().int().positive().max(20000).nullable(),
  height: z.number().int().positive().max(20000).nullable(),
});

export const snapshotProductImageSchema = baseImageSchema
  .extend({
    baseKey: z
      .string()
      .regex(/^products\/[0-9a-fA-F-]{36}\/[0-9a-fA-F-]{36}$/, 'Invalid product image key'),
    position: z.number().int().min(0),
    createdAt: timestampSchema,
  })
  .strict();

export const snapshotContentImageSchema = baseImageSchema
  .extend({
    baseKey: z.string().regex(/^content\/[0-9a-fA-F-]{36}$/, 'Invalid content image key'),
    createdAt: timestampSchema,
  })
  .strict();

export const snapshotCategorySchema = z
  .object({
    id: z.uuid(),
    slug: z.string().refine(isValidSlug, 'Invalid category slug'),
    name: z.string().trim().min(1).max(60),
    position: z.number().int().min(0),
  })
  .strict();

export const snapshotProductSchema = z
  .object({
    id: z.uuid(),
    slug: z.string().refine(isValidSlug, 'Invalid product slug'),
    title: z.string().trim().min(1).max(140),
    description: z.string().max(5000),
    priceCents: z.number().int().positive(),
    currency: z.literal('EUR'),
    categoryId: z.uuid(),
    availability: z.enum(AVAILABILITIES),
    isFeatured: z.boolean(),
    wallapopUrl: wallapopUrlSchema.nullable(),
    instagramUrl: instagramUrlSchema.nullable(),
    materials: optionalTextSchema(2000),
    dimensions: optionalTextSchema(1000),
    care: optionalTextSchema(2000),
    publishedAt: optionalTimestampSchema,
    soldAt: optionalTimestampSchema,
    createdAt: timestampSchema,
    updatedAt: timestampSchema,
    images: z.array(snapshotProductImageSchema).min(1).max(MAX_PRODUCT_IMAGES),
  })
  .strict();

export const snapshotPayloadSchema = z
  .object({
    schemaVersion: z.literal(SNAPSHOT_SCHEMA_VERSION),
    products: z.array(snapshotProductSchema),
    categories: z.array(snapshotCategorySchema),
    content: siteContentSchema,
    contentImages: z.array(snapshotContentImageSchema),
  })
  .strict()
  .superRefine((payload, ctx) => {
    const categoryIds = new Set(payload.categories.map((category) => category.id));
    const contentImageIds = new Set(payload.contentImages.map((image) => image.id));
    const productSlugs = new Set<string>();
    const productIds = new Set<string>();
    const imageKeys = new Set<string>();

    for (const product of payload.products) {
      if (!categoryIds.has(product.categoryId)) {
        ctx.addIssue({
          code: 'custom',
          path: ['products'],
          message: `Product ${product.id} references an unknown category`,
        });
      }
      if (productSlugs.has(product.slug)) {
        ctx.addIssue({
          code: 'custom',
          path: ['products'],
          message: `Duplicate product slug ${product.slug}`,
        });
      }
      productSlugs.add(product.slug);

      if (productIds.has(product.id)) {
        ctx.addIssue({
          code: 'custom',
          path: ['products'],
          message: `Duplicate product id ${product.id}`,
        });
      }
      productIds.add(product.id);

      for (const image of product.images) {
        if (!image.baseKey.startsWith(`products/${product.id}/`)) {
          ctx.addIssue({
            code: 'custom',
            path: ['products'],
            message: `Image ${image.id} is not scoped to product ${product.id}`,
          });
        }
        if (imageKeys.has(image.baseKey)) {
          ctx.addIssue({
            code: 'custom',
            path: ['products'],
            message: `Duplicate image key ${image.baseKey}`,
          });
        }
        imageKeys.add(image.baseKey);
      }
    }

    for (const imageId of [payload.content.hero.imageId, payload.content.about.imageId]) {
      if (imageId !== null && !contentImageIds.has(imageId)) {
        ctx.addIssue({
          code: 'custom',
          path: ['content'],
          message: `Content references unknown image ${imageId}`,
        });
      }
    }
  });

export const snapshotSchema = snapshotPayloadSchema
  .extend({
    revision: z.string().regex(/^[a-f0-9]{64}$/, 'Invalid revision'),
    publishedAt: timestampSchema,
  })
  .strict();

export const currentPointerSchema = z
  .object({
    revision: z.string().regex(/^[a-f0-9]{64}$/),
    snapshotKey: z.string().min(1).max(200),
    publishedAt: timestampSchema,
  })
  .strict();

export const buildManifestSchema = z
  .object({
    revision: z.string().regex(/^[a-f0-9]{64}$/),
    snapshotKey: z.string().min(1).max(200),
    publishedAt: timestampSchema,
    builtAt: timestampSchema,
    buildCommit: z.string().max(100),
  })
  .strict();

export type SnapshotProductImage = z.infer<typeof snapshotProductImageSchema>;
export type SnapshotContentImage = z.infer<typeof snapshotContentImageSchema>;
export type SnapshotCategory = z.infer<typeof snapshotCategorySchema>;
export type SnapshotProduct = z.infer<typeof snapshotProductSchema>;
export type SnapshotPayload = z.infer<typeof snapshotPayloadSchema>;
export type SiteSnapshot = z.infer<typeof snapshotSchema>;
export type CurrentPointer = z.infer<typeof currentPointerSchema>;
export type BuildManifest = z.infer<typeof buildManifestSchema>;

export function snapshotKeyForRevision(revision: string): string {
  return `snapshots/${revision}.json`;
}

function sortByKeys<T>(items: readonly T[], compare: (a: T, b: T) => number): T[] {
  return [...items].sort(compare);
}

export function normaliseSnapshotPayload(payload: SnapshotPayload): SnapshotPayload {
  return {
    ...payload,
    categories: sortByKeys(
      payload.categories,
      (a, b) => a.position - b.position || a.id.localeCompare(b.id),
    ),
    products: sortByKeys(payload.products, (a, b) => a.id.localeCompare(b.id)).map((product) => ({
      ...product,
      images: sortByKeys(
        product.images,
        (a, b) => a.position - b.position || a.id.localeCompare(b.id),
      ),
    })),
    contentImages: sortByKeys(payload.contentImages, (a, b) => a.id.localeCompare(b.id)),
  };
}

function sortForCanonicalJson(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortForCanonicalJson);
  if (value !== null && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    const sorted: Record<string, unknown> = {};
    for (const key of Object.keys(record).sort()) {
      sorted[key] = sortForCanonicalJson(record[key]);
    }
    return sorted;
  }
  return value;
}

export function canonicalJson(value: unknown): string {
  return JSON.stringify(sortForCanonicalJson(value));
}

export async function sha256Hex(value: string): Promise<string> {
  const bytes = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

export async function computeSnapshotRevision(payload: SnapshotPayload): Promise<string> {
  return sha256Hex(canonicalJson(payload));
}

export async function createSnapshot(
  input: SnapshotPayload,
  publishedAt: string,
): Promise<SiteSnapshot> {
  const parsed = snapshotPayloadSchema.parse(input);
  const payload = normaliseSnapshotPayload(parsed);
  const revision = await computeSnapshotRevision(payload);
  return snapshotSchema.parse({ ...payload, revision, publishedAt });
}

export function snapshotPayloadOf(snapshot: SiteSnapshot): SnapshotPayload {
  return snapshotPayloadSchema.parse({
    schemaVersion: snapshot.schemaVersion,
    products: snapshot.products,
    categories: snapshot.categories,
    content: snapshot.content,
    contentImages: snapshot.contentImages,
  });
}

export async function verifySnapshotRevision(snapshot: SiteSnapshot): Promise<boolean> {
  const parsed = snapshotSchema.parse(snapshot);
  const payload = normaliseSnapshotPayload(snapshotPayloadOf(parsed));
  const expected = await computeSnapshotRevision(payload);
  if (expected.length !== parsed.revision.length) return false;
  let mismatch = 0;
  for (let index = 0; index < expected.length; index += 1) {
    mismatch |= expected.charCodeAt(index) ^ parsed.revision.charCodeAt(index);
  }
  return mismatch === 0;
}

export async function parseAndVerifySnapshot(value: unknown): Promise<SiteSnapshot> {
  const snapshot = snapshotSchema.parse(value);
  if (!(await verifySnapshotRevision(snapshot))) {
    throw new Error('Snapshot revision does not match its payload');
  }
  return snapshot;
}

export function availabilityRank(availability: Availability): number {
  switch (availability) {
    case 'available':
      return 0;
    case 'reserved':
      return 1;
    case 'sold':
      return 2;
  }
}
