import {
  type AboutContent,
  aboutContentSchema,
  announcementContentSchema,
  type CommissionContent,
  commissionContentSchema,
  createSnapshot,
  type HeroContent,
  heroContentSchema,
  type ImageFormat,
  type SiteSnapshot,
  SNAPSHOT_SCHEMA_VERSION,
  type SnapshotCategory,
  type SnapshotContentImage,
  type SnapshotPayload,
  type SnapshotProduct,
  type SnapshotProductImage,
  type SocialLinks,
  snapshotProductSchema,
  socialLinksSchema,
} from '@atelier/shared';
import type { ZodError, ZodType } from 'zod';
import {
  type ContentImageRow,
  getCategories,
  getContentImages,
  getProductImages,
  getPublishedProducts,
  getSiteContentRows,
  type ProductImageRow,
  type SiteContentRow,
} from './repo.ts';

export interface PublishIssue {
  path: string;
  message: string;
}

export type BuildSnapshotResult =
  { ok: true; snapshot: SiteSnapshot } | { ok: false; errors: PublishIssue[] };

function zodIssues(error: ZodError, prefix: string): PublishIssue[] {
  return error.issues.map((issue) => ({
    path: [prefix, ...issue.path.map(String)].filter(Boolean).join('.'),
    message: issue.message,
  }));
}

function parseWidths(raw: string): number[] | null {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (
      Array.isArray(parsed) &&
      parsed.every((value) => typeof value === 'number' && Number.isInteger(value) && value > 0)
    ) {
      return parsed;
    }
  } catch {
    return null;
  }
  return null;
}

function mapImage(row: ProductImageRow): SnapshotProductImage {
  return {
    id: row.id,
    baseKey: row.base_key,
    altText: row.alt_text,
    format: row.format as ImageFormat,
    variantWidths: parseWidths(row.variant_widths_json) ?? [],
    width: row.width,
    height: row.height,
    position: row.position,
    createdAt: row.created_at,
  };
}

function mapContentImage(row: ContentImageRow): SnapshotContentImage {
  return {
    id: row.id,
    baseKey: row.base_key,
    altText: row.alt_text,
    format: row.format as ImageFormat,
    variantWidths: parseWidths(row.variant_widths_json) ?? [],
    width: row.width,
    height: row.height,
    createdAt: row.created_at,
  };
}

function parseJsonRow<T>(
  row: SiteContentRow | undefined,
  key: string,
  schema: ZodType<T>,
  errors: PublishIssue[],
): T | null {
  if (!row) {
    errors.push({ path: `content.${key}`, message: 'Falta contenido obligatorio' });
    return null;
  }
  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(row.value_json);
  } catch {
    errors.push({ path: `content.${key}`, message: 'JSON de contenido inválido' });
    return null;
  }
  const result = schema.safeParse(parsedJson);
  if (!result.success) {
    errors.push(...zodIssues(result.error, `content.${key}`));
    return null;
  }
  return result.data;
}

export async function buildPublishedSnapshotFromDb(
  db: D1Database,
  publishedAt: string,
): Promise<BuildSnapshotResult> {
  const [categoryRows, productRows, imageRows, contentImageRows, contentRows] = await Promise.all([
    getCategories(db),
    getPublishedProducts(db),
    getProductImages(db),
    getContentImages(db),
    getSiteContentRows(db),
  ]);

  const errors: PublishIssue[] = [];
  const categories: SnapshotCategory[] = categoryRows.map((row) => ({
    id: row.id,
    slug: row.slug,
    name: row.name,
    position: row.position,
  }));
  const categoryIds = new Set(categories.map((category) => category.id));

  const imagesByProduct = new Map<string, SnapshotProductImage[]>();
  for (const row of imageRows) {
    if (parseWidths(row.variant_widths_json) === null) {
      errors.push({
        path: `products.${row.product_id}.images.${row.id}.variantWidths`,
        message: 'Anchos de variante inválidos',
      });
    }
    const list = imagesByProduct.get(row.product_id) ?? [];
    list.push(mapImage(row));
    imagesByProduct.set(row.product_id, list);
  }

  const products: SnapshotProduct[] = [];
  for (const row of productRows) {
    if (!categoryIds.has(row.category_id)) {
      errors.push({
        path: `products.${row.id}.categoryId`,
        message: 'La categoría no existe',
      });
    }
    if (row.price_cents <= 0) {
      errors.push({
        path: `products.${row.id}.priceCents`,
        message: 'El precio debe ser mayor que 0 para publicar',
      });
    }
    const productImages = imagesByProduct.get(row.id) ?? [];
    if (productImages.length === 0) {
      errors.push({
        path: `products.${row.id}.images`,
        message: 'Añade al menos una imagen para publicar',
      });
    }
    const candidate = {
      id: row.id,
      slug: row.slug,
      title: row.title,
      description: row.description,
      priceCents: row.price_cents,
      currency: row.currency,
      categoryId: row.category_id,
      availability: row.availability,
      isFeatured: row.is_featured === 1,
      wallapopUrl: row.wallapop_url,
      instagramUrl: row.instagram_url,
      materials: row.materials,
      dimensions: row.dimensions,
      care: row.care,
      publishedAt: row.published_at,
      soldAt: row.sold_at,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      images: productImages,
    };
    const result = snapshotProductSchema.safeParse(candidate);
    if (!result.success) {
      errors.push(...zodIssues(result.error, `products.${row.id}`));
    } else {
      products.push(result.data);
    }
  }

  const contentImages: SnapshotContentImage[] = [];
  for (const row of contentImageRows) {
    if (parseWidths(row.variant_widths_json) === null) {
      errors.push({
        path: `contentImages.${row.id}.variantWidths`,
        message: 'Anchos de variante inválidos',
      });
    }
    contentImages.push(mapContentImage(row));
  }

  const contentByKey = new Map(contentRows.map((row) => [row.key, row]));
  const hero = parseJsonRow<HeroContent>(
    contentByKey.get('hero'),
    'hero',
    heroContentSchema,
    errors,
  );
  const about = parseJsonRow<AboutContent>(
    contentByKey.get('about'),
    'about',
    aboutContentSchema,
    errors,
  );
  const commission = parseJsonRow<CommissionContent>(
    contentByKey.get('commission'),
    'commission',
    commissionContentSchema,
    errors,
  );
  const socialLinks = parseJsonRow<SocialLinks>(
    contentByKey.get('social_links'),
    'social_links',
    socialLinksSchema,
    errors,
  );
  const announcement = parseJsonRow<string>(
    contentByKey.get('announcement'),
    'announcement',
    announcementContentSchema,
    errors,
  );

  if (
    errors.length > 0 ||
    !hero ||
    !about ||
    !commission ||
    !socialLinks ||
    announcement === null
  ) {
    return { ok: false, errors };
  }

  const payload: SnapshotPayload = {
    schemaVersion: SNAPSHOT_SCHEMA_VERSION,
    products,
    categories,
    content: { hero, about, commission, socialLinks, announcement },
    contentImages,
  };

  try {
    const snapshot = await createSnapshot(payload, publishedAt);
    return { ok: true, snapshot };
  } catch (error) {
    const zodError = error as ZodError;
    if (Array.isArray(zodError.issues)) {
      return { ok: false, errors: zodIssues(zodError, 'snapshot') };
    }
    return {
      ok: false,
      errors: [{ path: 'snapshot', message: error instanceof Error ? error.message : 'Error' }],
    };
  }
}
