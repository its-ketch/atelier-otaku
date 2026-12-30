import {
  type AboutContent,
  aboutContentSchema,
  announcementContentSchema,
  buildCommissionEmailPayload,
  buildManifestSchema,
  type CommissionContent,
  type CommissionStatus,
  type CurrentPointer,
  categoryCreateInputSchema,
  categoryOrderInputSchema,
  categoryUpdateInputSchema,
  commissionContentSchema,
  commissionStatusUpdateSchema,
  contentImageAltSchema,
  contentImageBaseKey,
  currentPointerSchema,
  generateUniqueCategorySlug,
  generateUniqueProductSlug,
  type HeroContent,
  heroContentSchema,
  imageVariantKey,
  isReservedProductSlug,
  MAX_PRODUCT_IMAGES,
  type ProductUpdateInput,
  parseAndVerifySnapshot,
  productCreateInputSchema,
  productImageAltSchema,
  productImageBaseKey,
  productImageOrderSchema,
  productPublishIssues,
  productUpdateInputSchema,
  type SiteSnapshot,
  type SocialLinks,
  sendCommissionEmail,
  siteContentUpdateInputSchema,
  snapshotKeyForRevision,
  socialLinksSchema,
  wallapopImageUrlSchema,
  wallapopItemUrlSchema,
} from '@atelier/shared';
import { Hono } from 'hono';
import {
  isDevAuthMisconfigured,
  isLocalHostname,
  resolveDevIdentity,
  verifyAccessJwt,
} from './auth.ts';
import type { AdminIdentity, AppBindings, AppEnv } from './env.ts';
import {
  parseImageUploadForm,
  validateContentImageUpload,
  validateProductImageUpload,
} from './image-upload.ts';
import { runMaintenance } from './maintenance.ts';
import {
  evaluatePublish,
  type PublishConfirmation,
  type PublishEvaluation,
} from './publish-state.ts';
import {
  type AdminProductRow,
  type CommissionRow,
  type ContentImageRow,
  countProductsInCategory,
  deleteCategoryRecord,
  deleteCommission,
  deleteContentImageRecord,
  deleteProductImageRecord,
  deleteProductRecord,
  getAdminProductById,
  getAdminProducts,
  getAllProductImages,
  getCategories,
  getCategoriesWithProductCounts,
  getCategoryById,
  getCategorySlugs,
  getCommissionById,
  getCommissionCountsByStatus,
  getContentImageById,
  getContentImages,
  getLatestPublishEvent,
  getOtherProductSlugs,
  getProductCountsByAvailability,
  getProductCountsByStatus,
  getProductImageById,
  getProductImagesForProduct,
  getProductSlugs,
  getSiteContentRows,
  insertAuditLog,
  insertCategoryRecord,
  insertContentImageRecord,
  insertProductImageRecord,
  insertProductRecord,
  insertPublishEvent,
  listCommissions,
  type ProductImageRow,
  type ProductRecordInput,
  type PublishEventRow,
  touchProductUpdatedAt,
  updateCategoryPositions,
  updateCategoryRecord,
  updateCommissionStatus,
  updateContentImageAltText,
  updateProductImageAltText,
  updateProductImagePositions,
  updateProductRecord,
  updatePublishEvent,
  upsertSiteContentRows,
} from './repo.ts';
import { type BuildSnapshotResult, buildPublishedSnapshotFromDb } from './snapshot-builder.ts';
import { fetchWallapopImage, previewWallapopListing } from './wallapop-assist.ts';

const app = new Hono<AppBindings>();

const ADMIN_CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self' data: blob:",
  "font-src 'self'",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');

function nowIso(): string {
  return new Date().toISOString();
}

function isLocalRequestUrl(rawUrl: string): boolean {
  try {
    return isLocalHostname(new URL(rawUrl).hostname);
  } catch {
    return false;
  }
}

function contentTypeForKey(key: string): string {
  if (key.endsWith('.webp')) return 'image/webp';
  if (key.endsWith('.jpg') || key.endsWith('.jpeg')) return 'image/jpeg';
  if (key.endsWith('.json')) return 'application/json; charset=utf-8';
  return 'application/octet-stream';
}

app.use('*', async (c, next) => {
  await next();
  c.header('X-Content-Type-Options', 'nosniff');
  c.header('Referrer-Policy', 'strict-origin-when-cross-origin');
  c.header('X-Frame-Options', 'DENY');
  c.header('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=(), usb=()');
  c.header('X-Robots-Tag', 'noindex, nofollow');
  if (!import.meta.env.DEV) {
    c.header('Content-Security-Policy', ADMIN_CSP);
  }
  if (c.req.path.startsWith('/api/')) {
    c.header('Cache-Control', 'no-store');
  }
});

app.use('/api/*', async (c, next) => {
  if (
    isDevAuthMisconfigured({
      isDevBuild: import.meta.env.DEV,
      environment: c.env.ENVIRONMENT,
    })
  ) {
    return c.json({ error: 'Configuración de entorno inválida' }, 500);
  }

  const url = new URL(c.req.url);
  let identity: AdminIdentity | null = null;
  if (import.meta.env.DEV) {
    identity = resolveDevIdentity({
      isDevBuild: true,
      environment: c.env.ENVIRONMENT,
      hostname: url.hostname,
    });
  }
  if (!identity) {
    identity = await verifyAccessJwt(c.req.raw, c.env);
  }
  if (!identity) {
    return c.json({ error: 'No autorizado' }, 401);
  }
  c.set('identity', identity);

  if (!['GET', 'HEAD', 'OPTIONS'].includes(c.req.method)) {
    const origin = c.req.header('Origin');
    if (origin && origin !== url.origin) {
      return c.json({ error: 'Origen no permitido' }, 403);
    }
    const fetchSite = c.req.header('Sec-Fetch-Site');
    if (fetchSite && fetchSite !== 'same-origin' && fetchSite !== 'none') {
      return c.json({ error: 'Origen no permitido' }, 403);
    }
  }

  await next();
});

async function readCurrentPointer(env: AppEnv): Promise<CurrentPointer | null> {
  const object = await env.MEDIA_PUBLIC.get('current.json');
  if (!object) return null;
  try {
    const parsed = currentPointerSchema.safeParse(JSON.parse(await object.text()));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

async function readPublishedSnapshot(env: AppEnv): Promise<SiteSnapshot | null> {
  const pointer = await readCurrentPointer(env);
  if (!pointer) return null;
  const object = await env.MEDIA_PUBLIC.get(pointer.snapshotKey);
  if (!object) return null;
  try {
    return await parseAndVerifySnapshot(JSON.parse(await object.text()));
  } catch {
    return null;
  }
}

function mapPublishEvent(row: PublishEventRow) {
  return {
    id: row.id,
    actorEmail: row.actor_email,
    snapshotKey: row.snapshot_key,
    snapshotRevision: row.snapshot_revision,
    requestedAt: row.requested_at,
    status: row.status,
    confirmedAt: row.confirmed_at,
    note: row.note,
  };
}

function mapCommission(row: CommissionRow) {
  return {
    id: row.id,
    name: row.name,
    contact: row.contact,
    contactType: row.contact_type,
    message: row.message,
    budget: row.budget,
    referenceImageKey: row.reference_image_key,
    status: row.status as CommissionStatus,
    consentAt: row.consent_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

interface FieldIssue {
  path: string;
  message: string;
}

function zodFieldIssues(error: {
  issues: ReadonlyArray<{ path: ReadonlyArray<PropertyKey>; message: string }>;
}): FieldIssue[] {
  return error.issues.map((issue) => ({
    path: issue.path.map(String).join('.'),
    message: issue.message,
  }));
}

function parseVariantWidths(raw: string): number[] {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed.filter(
        (value): value is number =>
          typeof value === 'number' && Number.isInteger(value) && value > 0,
      );
    }
  } catch {
    // Fall through to an empty list for malformed rows.
  }
  return [];
}

function mapProductImage(row: ProductImageRow) {
  return {
    id: row.id,
    baseKey: row.base_key,
    altText: row.alt_text,
    format: row.format,
    variantWidths: parseVariantWidths(row.variant_widths_json),
    width: row.width,
    height: row.height,
    position: row.position,
  };
}

function mapContentImage(row: ContentImageRow) {
  return {
    id: row.id,
    baseKey: row.base_key,
    altText: row.alt_text,
    format: row.format,
    variantWidths: parseVariantWidths(row.variant_widths_json),
    width: row.width,
    height: row.height,
    createdAt: row.created_at,
  };
}

function mapAdminProduct(row: AdminProductRow, images: readonly ProductImageRow[]) {
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    description: row.description,
    priceCents: row.price_cents,
    currency: row.currency,
    categoryId: row.category_id,
    categoryName: row.category_name,
    categorySlug: row.category_slug,
    status: row.status,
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
    images: images.map(mapProductImage),
  };
}

async function writeAudit(
  env: AppEnv,
  actorEmail: string,
  action: string,
  entityType: string,
  entityId: string | null,
  metadata: unknown,
  createdAt: string,
): Promise<void> {
  await insertAuditLog(env.DB, {
    id: crypto.randomUUID(),
    actorEmail,
    action,
    entityType,
    entityId,
    metadataJson: metadata === null ? null : JSON.stringify(metadata),
    createdAt,
  });
}

interface StoredImageVariants {
  base_key: string;
  format: string;
  variant_widths_json: string;
}

async function deleteImageVariants(
  env: AppEnv,
  rows: readonly StoredImageVariants[],
): Promise<void> {
  const keys: string[] = [];
  for (const row of rows) {
    const format = row.format === 'webp' ? 'webp' : 'jpeg';
    for (const width of parseVariantWidths(row.variant_widths_json)) {
      keys.push(imageVariantKey(row.base_key, width, format));
    }
  }
  if (keys.length === 0) return;
  try {
    await env.MEDIA_PUBLIC.delete(keys);
  } catch {
    // Best effort; metadata is removed even if an R2 delete fails.
  }
}

function imageFormatForContentType(format: string): string {
  return format === 'webp' ? 'image/webp' : 'image/jpeg';
}

interface PublishState {
  latestEvent: ReturnType<typeof mapPublishEvent> | null;
  currentPointer: CurrentPointer | null;
  live: boolean;
  hasUnpublishedChanges: boolean;
  pendingRevision: string | null;
  validationErrors: { path: string; message: string }[];
  manifestRevision: string | null;
  manifestError: string | null;
  confirmation: PublishConfirmation;
  confirmationDeadline: string | null;
}

async function computePublishState(env: AppEnv): Promise<PublishState> {
  const built: BuildSnapshotResult = await buildPublishedSnapshotFromDb(env.DB, nowIso());
  const pointer = await readCurrentPointer(env);
  let latest = await getLatestPublishEvent(env.DB);
  let manifestRevision: string | null = null;
  let manifestError: string | null = null;

  if (!import.meta.env.DEV && latest) {
    if (!env.PUBLIC_BUILD_MANIFEST_URL) {
      manifestError = 'PUBLIC_BUILD_MANIFEST_URL no configurado';
    } else {
      try {
        const separator = env.PUBLIC_BUILD_MANIFEST_URL.includes('?') ? '&' : '?';
        const response = await fetch(
          `${env.PUBLIC_BUILD_MANIFEST_URL}${separator}t=${Date.now()}`,
          { headers: { 'Cache-Control': 'no-cache' } },
        );
        if (!response.ok) {
          manifestError = `build.json respondió ${response.status}`;
        } else {
          const manifest = buildManifestSchema.parse(await response.json());
          manifestRevision = manifest.revision;
        }
      } catch {
        manifestError = 'No se pudo leer build.json';
        manifestRevision = null;
      }
    }
  }

  const evaluated: PublishEvaluation = evaluatePublish({
    latest,
    pointer,
    manifestRevision,
    manifestError,
    isDev: import.meta.env.DEV,
    nowMs: Date.now(),
  });
  if (evaluated.markConfirmed && latest) {
    const confirmedAt = nowIso();
    await updatePublishEvent(env.DB, latest.id, {
      status: 'confirmed',
      confirmedAt,
      note: latest.note,
    });
    latest = { ...latest, status: 'confirmed', confirmed_at: confirmedAt };
  }

  const hasUnpublishedChanges =
    !pointer || !built.ok || built.snapshot.revision !== pointer.revision;

  return {
    latestEvent: latest ? mapPublishEvent(latest) : null,
    currentPointer: pointer,
    live: evaluated.live,
    hasUnpublishedChanges,
    pendingRevision: built.ok ? built.snapshot.revision : null,
    validationErrors: built.ok ? [] : built.errors,
    manifestRevision: evaluated.manifestRevision,
    manifestError: evaluated.manifestError,
    confirmation: evaluated.confirmation,
    confirmationDeadline: evaluated.confirmationDeadline,
  };
}

app.get('/api/me', (c) => {
  const identity = c.get('identity');
  const url = new URL(c.req.url);
  return c.json({
    identity,
    environment: c.env.ENVIRONMENT ?? null,
    isLocalDev: identity.isLocalDev,
    mediaBaseUrl: import.meta.env.DEV ? `${url.origin}/dev/media` : 'https://media.atelierotaku.es',
  });
});

app.get('/api/summary', async (c) => {
  const [statusCounts, availabilityCounts, commissionCounts, publish] = await Promise.all([
    getProductCountsByStatus(c.env.DB),
    getProductCountsByAvailability(c.env.DB),
    getCommissionCountsByStatus(c.env.DB),
    computePublishState(c.env),
  ]);
  const productCounts = {
    draft: statusCounts.draft ?? 0,
    published: statusCounts.published ?? 0,
    archived: statusCounts.archived ?? 0,
  };
  return c.json({
    counts: {
      products: {
        ...productCounts,
        total: productCounts.draft + productCounts.published + productCounts.archived,
      },
      availability: {
        available: availabilityCounts.available ?? 0,
        reserved: availabilityCounts.reserved ?? 0,
        sold: availabilityCounts.sold ?? 0,
      },
      commissions: {
        new: commissionCounts.new ?? 0,
        replied: commissionCounts.replied ?? 0,
        archived: commissionCounts.archived ?? 0,
        total:
          (commissionCounts.new ?? 0) +
          (commissionCounts.replied ?? 0) +
          (commissionCounts.archived ?? 0),
      },
    },
    publish,
    environment: c.env.ENVIRONMENT ?? null,
    isLocalDev: c.get('identity').isLocalDev,
  });
});

app.get('/api/products', async (c) => {
  const [rows, images] = await Promise.all([
    getAdminProducts(c.env.DB),
    getAllProductImages(c.env.DB),
  ]);
  const imagesByProduct = new Map<string, ProductImageRow[]>();
  for (const image of images) {
    const list = imagesByProduct.get(image.product_id) ?? [];
    list.push(image);
    imagesByProduct.set(image.product_id, list);
  }
  return c.json({
    products: rows.map((row) => mapAdminProduct(row, imagesByProduct.get(row.id) ?? [])),
  });
});

app.get('/api/products/:id', async (c) => {
  const row = await getAdminProductById(c.env.DB, c.req.param('id'));
  if (!row) return c.json({ error: 'Producto no encontrado' }, 404);
  const images = await getProductImagesForProduct(c.env.DB, row.id);
  return c.json({ product: mapAdminProduct(row, images) });
});

app.post('/api/products', async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = productCreateInputSchema.safeParse(body);
  if (!parsed.success) {
    return c.json(
      { error: 'Revisa los campos del producto', fieldErrors: zodFieldIssues(parsed.error) },
      422,
    );
  }
  const input = parsed.data;
  const category = await getCategoryById(c.env.DB, input.categoryId);
  if (!category) {
    return c.json(
      {
        error: 'La categoría seleccionada no existe',
        fieldErrors: [{ path: 'categoryId', message: 'Selecciona una categoría válida' }],
      },
      422,
    );
  }
  const existingSlugs = await getProductSlugs(c.env.DB);
  let slug: string;
  if (input.slug === null || input.slug === undefined) {
    slug = generateUniqueProductSlug(input.title, existingSlugs);
  } else {
    if (isReservedProductSlug(input.slug)) {
      return c.json(
        {
          error: 'Ese slug está reservado',
          fieldErrors: [{ path: 'slug', message: 'Ese slug está reservado por el sitio' }],
        },
        422,
      );
    }
    if (existingSlugs.includes(input.slug)) {
      return c.json(
        {
          error: 'Ya existe una pieza con ese slug',
          fieldErrors: [{ path: 'slug', message: 'Ya existe una pieza con ese slug' }],
        },
        409,
      );
    }
    slug = input.slug;
  }

  const now = nowIso();
  const record: ProductRecordInput = {
    id: crypto.randomUUID(),
    slug,
    title: input.title,
    description: input.description,
    priceCents: input.priceCents,
    currency: 'EUR',
    categoryId: input.categoryId,
    status: 'draft',
    availability: input.availability,
    isFeatured: input.isFeatured,
    wallapopUrl: input.wallapopUrl,
    instagramUrl: input.instagramUrl,
    materials: input.materials,
    dimensions: input.dimensions,
    care: input.care,
    publishedAt: null,
    soldAt: input.availability === 'sold' ? now : null,
    createdAt: now,
    updatedAt: now,
  };
  await insertProductRecord(c.env.DB, record);
  await writeAudit(
    c.env,
    c.get('identity').email,
    'product.create',
    'product',
    record.id,
    { slug, status: record.status },
    now,
  );
  const created = await getAdminProductById(c.env.DB, record.id);
  if (!created) return c.json({ error: 'No se pudo crear el producto' }, 500);
  return c.json({ product: mapAdminProduct(created, []) }, 201);
});

app.patch('/api/products/:id', async (c) => {
  const id = c.req.param('id');
  const existing = await getAdminProductById(c.env.DB, id);
  if (!existing) return c.json({ error: 'Producto no encontrado' }, 404);
  if (existing.status === 'archived') {
    return c.json({ error: 'Las piezas archivadas son de solo lectura' }, 409);
  }

  const body = await c.req.json().catch(() => null);
  const parsed = productUpdateInputSchema.safeParse(body);
  if (!parsed.success) {
    return c.json(
      { error: 'Revisa los campos del producto', fieldErrors: zodFieldIssues(parsed.error) },
      422,
    );
  }
  const input: ProductUpdateInput = parsed.data;
  const nextTitle = input.title ?? existing.title;
  const nextCategoryId = input.categoryId ?? existing.category_id;
  const nextStatus = input.status ?? existing.status;

  if (nextStatus !== existing.status) {
    const allowed =
      (existing.status === 'draft' && nextStatus === 'published') ||
      (existing.status === 'published' && nextStatus === 'archived');
    if (!allowed) {
      return c.json({ error: 'Cambio de estado no permitido' }, 409);
    }
  }

  const category = await getCategoryById(c.env.DB, nextCategoryId);
  if (!category) {
    return c.json(
      {
        error: 'La categoría seleccionada no existe',
        fieldErrors: [{ path: 'categoryId', message: 'Selecciona una categoría válida' }],
      },
      422,
    );
  }

  let nextSlug = existing.slug;
  if (input.slug !== undefined) {
    if (input.slug === null) {
      const otherSlugs = await getOtherProductSlugs(c.env.DB, id);
      nextSlug = generateUniqueProductSlug(nextTitle, otherSlugs);
    } else {
      if (isReservedProductSlug(input.slug)) {
        return c.json(
          {
            error: 'Ese slug está reservado',
            fieldErrors: [{ path: 'slug', message: 'Ese slug está reservado por el sitio' }],
          },
          422,
        );
      }
      if (input.slug !== existing.slug) {
        const otherSlugs = await getOtherProductSlugs(c.env.DB, id);
        if (otherSlugs.includes(input.slug)) {
          return c.json(
            {
              error: 'Ya existe una pieza con ese slug',
              fieldErrors: [{ path: 'slug', message: 'Ya existe una pieza con ese slug' }],
            },
            409,
          );
        }
      }
      nextSlug = input.slug;
    }
  }

  const images = await getProductImagesForProduct(c.env.DB, id);
  const next = {
    title: nextTitle,
    description: input.description ?? existing.description,
    priceCents: input.priceCents ?? existing.price_cents,
    categoryId: nextCategoryId,
    status: nextStatus,
    availability: input.availability ?? existing.availability,
    isFeatured: input.isFeatured ?? existing.is_featured === 1,
    wallapopUrl: input.wallapopUrl !== undefined ? input.wallapopUrl : existing.wallapop_url,
    instagramUrl: input.instagramUrl !== undefined ? input.instagramUrl : existing.instagram_url,
    materials: input.materials !== undefined ? input.materials : existing.materials,
    dimensions: input.dimensions !== undefined ? input.dimensions : existing.dimensions,
    care: input.care !== undefined ? input.care : existing.care,
    slug: nextSlug,
  };

  if (next.status === 'published' && existing.status !== 'published') {
    const issues = productPublishIssues(
      {
        title: next.title,
        priceCents: next.priceCents,
        categoryId: next.categoryId,
        wallapopUrl: next.wallapopUrl,
        instagramUrl: next.instagramUrl,
      },
      { categoryExists: true, imageCount: images.length },
    );
    if (issues.length > 0) {
      return c.json(
        { error: 'Revisa los campos antes de publicar la pieza', fieldErrors: issues },
        422,
      );
    }
  }

  const now = nowIso();
  const publishedAt =
    next.status === 'published' ? (existing.published_at ?? now) : existing.published_at;
  let soldAt = existing.sold_at;
  if (next.availability === 'sold') {
    if (existing.availability !== 'sold' || soldAt === null) soldAt = now;
  } else {
    soldAt = null;
  }

  const record: ProductRecordInput = {
    id,
    slug: nextSlug,
    title: next.title,
    description: next.description,
    priceCents: next.priceCents,
    currency: 'EUR',
    categoryId: next.categoryId,
    status: next.status,
    availability: next.availability,
    isFeatured: next.isFeatured,
    wallapopUrl: next.wallapopUrl,
    instagramUrl: next.instagramUrl,
    materials: next.materials,
    dimensions: next.dimensions,
    care: next.care,
    publishedAt,
    soldAt,
    createdAt: existing.created_at,
    updatedAt: now,
  };
  await updateProductRecord(c.env.DB, record);

  const warnings: { code: string; message: string }[] = [];
  const slugChanged = existing.slug !== nextSlug;
  if (slugChanged && existing.status === 'published') {
    warnings.push({
      code: 'slug_changed',
      message:
        'Has cambiado el slug de una pieza publicada: su URL anterior dejará de existir (no hay redirecciones).',
    });
  }
  const action =
    next.status === 'archived' && existing.status !== 'archived'
      ? 'product.archive'
      : 'product.update';
  await writeAudit(
    c.env,
    c.get('identity').email,
    action,
    'product',
    id,
    { slugChanged, status: next.status },
    now,
  );
  const refreshed = await getAdminProductById(c.env.DB, id);
  if (!refreshed) return c.json({ error: 'No se pudo actualizar el producto' }, 500);
  return c.json({ product: mapAdminProduct(refreshed, images), warnings });
});

app.delete('/api/products/:id', async (c) => {
  const id = c.req.param('id');
  const existing = await getAdminProductById(c.env.DB, id);
  if (!existing) return c.json({ error: 'Producto no encontrado' }, 404);
  if (existing.status !== 'draft') {
    return c.json(
      { error: 'Solo se pueden eliminar borradores. Archiva las piezas publicadas.' },
      409,
    );
  }
  const images = await getProductImagesForProduct(c.env.DB, id);
  const now = nowIso();
  await deleteProductRecord(c.env.DB, id);
  await deleteImageVariants(c.env, images);
  await writeAudit(c.env, c.get('identity').email, 'product.delete', 'product', id, null, now);
  return c.json({ ok: true });
});

app.post('/api/products/:id/images', async (c) => {
  const productId = c.req.param('id');
  const product = await getAdminProductById(c.env.DB, productId);
  if (!product) return c.json({ error: 'Producto no encontrado' }, 404);
  if (product.status === 'archived') {
    return c.json({ error: 'Las piezas archivadas son de solo lectura' }, 409);
  }
  const existingImages = await getProductImagesForProduct(c.env.DB, productId);
  if (existingImages.length >= MAX_PRODUCT_IMAGES) {
    return c.json({ error: `Una pieza no puede tener más de ${MAX_PRODUCT_IMAGES} imágenes` }, 409);
  }

  const parsedForm = await parseImageUploadForm(c.req.raw);
  if (!parsedForm.ok) {
    return c.json({ error: parsedForm.error }, parsedForm.status);
  }
  const validated = await validateProductImageUpload(parsedForm.form);
  if (!validated.ok) {
    return c.json(
      validated.fieldErrors
        ? { error: validated.error, fieldErrors: validated.fieldErrors }
        : { error: validated.error },
      validated.status,
    );
  }
  const { meta, uploads } = validated;
  const widths = meta.variantWidths;

  const imageId = crypto.randomUUID();
  const baseKey = productImageBaseKey(productId, imageId);
  const uploadedKeys: string[] = [];
  try {
    for (const upload of uploads) {
      const key = imageVariantKey(baseKey, upload.width, meta.format);
      await c.env.MEDIA_PUBLIC.put(key, upload.bytes, {
        httpMetadata: {
          contentType: imageFormatForContentType(meta.format),
          cacheControl: 'public, max-age=31536000, immutable',
        },
      });
      uploadedKeys.push(key);
    }
  } catch {
    await c.env.MEDIA_PUBLIC.delete(uploadedKeys).catch(() => undefined);
    return c.json({ error: 'No se pudo guardar la imagen' }, 500);
  }

  const now = nowIso();
  const latestImages = await getProductImagesForProduct(c.env.DB, productId);
  if (latestImages.length >= MAX_PRODUCT_IMAGES) {
    await c.env.MEDIA_PUBLIC.delete(uploadedKeys).catch(() => undefined);
    return c.json({ error: `Una pieza no puede tener más de ${MAX_PRODUCT_IMAGES} imágenes` }, 409);
  }
  const nextPosition = latestImages.reduce((max, image) => Math.max(max, image.position), -1) + 1;
  const row: ProductImageRow = {
    id: imageId,
    product_id: productId,
    base_key: baseKey,
    alt_text: meta.altText,
    format: meta.format,
    variant_widths_json: JSON.stringify(widths),
    width: meta.width,
    height: meta.height,
    position: nextPosition,
    created_at: now,
  };
  try {
    await insertProductImageRecord(c.env.DB, {
      id: imageId,
      productId,
      baseKey,
      altText: meta.altText,
      format: meta.format,
      variantWidthsJson: row.variant_widths_json,
      width: meta.width,
      height: meta.height,
      position: nextPosition,
      createdAt: now,
    });
  } catch (error) {
    await c.env.MEDIA_PUBLIC.delete(uploadedKeys).catch(() => undefined);
    throw error;
  }
  await touchProductUpdatedAt(c.env.DB, productId, now);
  await writeAudit(
    c.env,
    c.get('identity').email,
    'product.image.add',
    'product',
    productId,
    { imageId },
    now,
  );
  return c.json({ image: mapProductImage(row) }, 201);
});

app.patch('/api/products/:productId/images/:imageId', async (c) => {
  const { productId, imageId } = c.req.param();
  const product = await getAdminProductById(c.env.DB, productId);
  if (!product) return c.json({ error: 'Producto no encontrado' }, 404);
  if (product.status === 'archived') {
    return c.json({ error: 'Las piezas archivadas son de solo lectura' }, 409);
  }
  const existing = await getProductImageById(c.env.DB, productId, imageId);
  if (!existing) return c.json({ error: 'Imagen no encontrada' }, 404);
  const body = await c.req.json().catch(() => null);
  const parsed = productImageAltSchema.safeParse(body);
  if (!parsed.success) {
    return c.json(
      { error: 'Revisa el texto alternativo', fieldErrors: zodFieldIssues(parsed.error) },
      422,
    );
  }
  const now = nowIso();
  await updateProductImageAltText(c.env.DB, productId, imageId, parsed.data.altText);
  await touchProductUpdatedAt(c.env.DB, productId, now);
  await writeAudit(
    c.env,
    c.get('identity').email,
    'product.image.update',
    'product',
    productId,
    { imageId },
    now,
  );
  return c.json({
    image: mapProductImage({ ...existing, alt_text: parsed.data.altText }),
  });
});

app.delete('/api/products/:productId/images/:imageId', async (c) => {
  const { productId, imageId } = c.req.param();
  const product = await getAdminProductById(c.env.DB, productId);
  if (!product) return c.json({ error: 'Producto no encontrado' }, 404);
  if (product.status === 'archived') {
    return c.json({ error: 'Las piezas archivadas son de solo lectura' }, 409);
  }
  const existing = await getProductImageById(c.env.DB, productId, imageId);
  if (!existing) return c.json({ error: 'Imagen no encontrada' }, 404);
  const images = await getProductImagesForProduct(c.env.DB, productId);
  const now = nowIso();
  await deleteProductImageRecord(c.env.DB, productId, imageId);
  const remaining = images.filter((image) => image.id !== imageId);
  await updateProductImagePositions(
    c.env.DB,
    productId,
    remaining.map((image) => image.id),
  );
  await deleteImageVariants(c.env, [existing]);
  await touchProductUpdatedAt(c.env.DB, productId, now);
  await writeAudit(
    c.env,
    c.get('identity').email,
    'product.image.delete',
    'product',
    productId,
    { imageId },
    now,
  );
  return c.json({
    ok: true,
    images: remaining.map((image, position) => mapProductImage({ ...image, position })),
  });
});

app.put('/api/products/:id/images/order', async (c) => {
  const productId = c.req.param('id');
  const product = await getAdminProductById(c.env.DB, productId);
  if (!product) return c.json({ error: 'Producto no encontrado' }, 404);
  if (product.status === 'archived') {
    return c.json({ error: 'Las piezas archivadas son de solo lectura' }, 409);
  }
  const body = await c.req.json().catch(() => null);
  const parsed = productImageOrderSchema.safeParse(body);
  if (!parsed.success) {
    return c.json(
      { error: 'Orden de imágenes inválido', fieldErrors: zodFieldIssues(parsed.error) },
      422,
    );
  }
  const images = await getProductImagesForProduct(c.env.DB, productId);
  const byId = new Map(images.map((image) => [image.id, image]));
  const ids = parsed.data.imageIds;
  if (ids.length !== images.length || ids.some((id) => !byId.has(id))) {
    return c.json({ error: 'El orden debe incluir todas las imágenes de la pieza' }, 422);
  }
  const now = nowIso();
  await updateProductImagePositions(c.env.DB, productId, ids);
  await touchProductUpdatedAt(c.env.DB, productId, now);
  await writeAudit(
    c.env,
    c.get('identity').email,
    'product.image.order',
    'product',
    productId,
    null,
    now,
  );
  const ordered = ids.map((id, position) => {
    const image = byId.get(id);
    if (!image) throw new Error('Image disappeared while reordering');
    return mapProductImage({ ...image, position });
  });
  return c.json({ images: ordered });
});

function mapCategory(
  row: { id: string; slug: string; name: string; position: number },
  productCount: number,
) {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    position: row.position,
    productCount,
  };
}

async function readCategoriesWithCounts(env: AppEnv) {
  const rows = await getCategoriesWithProductCounts(env.DB);
  return rows.map((row) => mapCategory(row, Number(row.product_count)));
}

async function readAdminContent(env: AppEnv) {
  const [rows, contentImageRows] = await Promise.all([
    getSiteContentRows(env.DB),
    getContentImages(env.DB),
  ]);
  const byKey = new Map(rows.map((row) => [row.key, row]));
  const read = <T>(key: string, parse: (value: unknown) => T | null): T | null => {
    const row = byKey.get(key);
    if (!row) return null;
    try {
      return parse(JSON.parse(row.value_json));
    } catch {
      return null;
    }
  };
  const parseWith =
    <T>(schema: {
      safeParse: (value: unknown) => { success: true; data: T } | { success: false };
    }) =>
    (value: unknown): T | null => {
      const result = schema.safeParse(value);
      return result.success ? result.data : null;
    };

  return {
    content: {
      hero: read<HeroContent>('hero', parseWith(heroContentSchema)),
      about: read<AboutContent>('about', parseWith(aboutContentSchema)),
      commission: read<CommissionContent>('commission', parseWith(commissionContentSchema)),
      socialLinks: read<SocialLinks>('social_links', parseWith(socialLinksSchema)),
      announcement: read<string>('announcement', parseWith(announcementContentSchema)),
    },
    contentImages: contentImageRows.map(mapContentImage),
  };
}

function jsonContainsImageId(value: unknown, imageId: string): boolean {
  if (Array.isArray(value)) return value.some((item) => jsonContainsImageId(item, imageId));
  if (value !== null && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    if (record.imageId === imageId) return true;
    return Object.values(record).some((item) => jsonContainsImageId(item, imageId));
  }
  return false;
}

app.post('/api/wallapop/preview', async (c) => {
  const body: unknown = await c.req.json().catch(() => null);
  const rawUrl =
    body !== null && typeof body === 'object' && 'url' in body
      ? (body as { url?: unknown }).url
      : null;
  const parsed = wallapopItemUrlSchema.safeParse(rawUrl);
  if (!parsed.success) {
    return c.json(
      { error: 'La URL de Wallapop no es válida. Pega un enlace https://es.wallapop.com/item/…' },
      422,
    );
  }
  try {
    const preview = await previewWallapopListing(parsed.data);
    return c.json({ preview });
  } catch {
    return c.json(
      {
        error:
          'No se pudo leer el anuncio de Wallapop. Puede estar bloqueado o haber cambiado; puedes rellenar los datos a mano.',
      },
      502,
    );
  }
});

app.get('/api/wallapop/image', async (c) => {
  const parsed = wallapopImageUrlSchema.safeParse(c.req.query('url'));
  if (!parsed.success) {
    return c.json({ error: 'Imagen de Wallapop no permitida' }, 400);
  }
  try {
    const image = await fetchWallapopImage(parsed.data);
    const extension = image.format === 'jpeg' ? 'jpg' : image.format;
    return new Response(image.bytes, {
      status: 200,
      headers: {
        'Content-Type': image.contentType,
        'Content-Disposition': `inline; filename="wallapop.${extension}"`,
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch {
    return c.json({ error: 'No se pudo descargar la imagen de Wallapop' }, 502);
  }
});

app.get('/api/categories', async (c) => {
  return c.json({ categories: await readCategoriesWithCounts(c.env) });
});

app.post('/api/categories', async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = categoryCreateInputSchema.safeParse(body);
  if (!parsed.success) {
    return c.json(
      { error: 'Revisa el nombre de la categoría', fieldErrors: zodFieldIssues(parsed.error) },
      422,
    );
  }
  const existing = await getCategories(c.env.DB);
  const duplicate = existing.some(
    (category) =>
      category.name.toLocaleLowerCase('es') === parsed.data.name.toLocaleLowerCase('es'),
  );
  if (duplicate) {
    return c.json(
      {
        error: 'Ya existe una categoría con ese nombre',
        fieldErrors: [{ path: 'name', message: 'Ya existe una categoría con ese nombre' }],
      },
      409,
    );
  }
  const slug = generateUniqueCategorySlug(parsed.data.name, await getCategorySlugs(c.env.DB));
  const position = existing.reduce((max, category) => Math.max(max, category.position), -1) + 1;
  const now = nowIso();
  const record = {
    id: crypto.randomUUID(),
    slug,
    name: parsed.data.name,
    position,
  };
  await insertCategoryRecord(c.env.DB, { ...record, now });
  await writeAudit(
    c.env,
    c.get('identity').email,
    'category.create',
    'category',
    record.id,
    { slug },
    now,
  );
  return c.json({ category: mapCategory(record, 0) }, 201);
});

app.put('/api/categories/order', async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = categoryOrderInputSchema.safeParse(body);
  if (!parsed.success) {
    return c.json(
      { error: 'Orden de categorías inválido', fieldErrors: zodFieldIssues(parsed.error) },
      422,
    );
  }
  const existing = await getCategories(c.env.DB);
  const existingIds = new Set(existing.map((category) => category.id));
  const ids = parsed.data.categoryIds;
  if (ids.length !== existing.length || ids.some((id) => !existingIds.has(id))) {
    return c.json(
      {
        error: 'El orden debe incluir todas las categorías',
        fieldErrors: [{ path: 'categoryIds', message: 'Incluye todas las categorías' }],
      },
      422,
    );
  }
  const now = nowIso();
  await updateCategoryPositions(c.env.DB, ids, now);
  await writeAudit(c.env, c.get('identity').email, 'category.order', 'category', null, null, now);
  return c.json({ categories: await readCategoriesWithCounts(c.env) });
});

app.patch('/api/categories/:id', async (c) => {
  const id = c.req.param('id');
  const existing = await getCategoryById(c.env.DB, id);
  if (!existing) return c.json({ error: 'Categoría no encontrada' }, 404);
  const body = await c.req.json().catch(() => null);
  const parsed = categoryUpdateInputSchema.safeParse(body);
  if (!parsed.success) {
    return c.json(
      { error: 'Revisa el nombre de la categoría', fieldErrors: zodFieldIssues(parsed.error) },
      422,
    );
  }
  const categories = await getCategories(c.env.DB);
  const duplicate = categories.some(
    (category) =>
      category.id !== id &&
      category.name.toLocaleLowerCase('es') === parsed.data.name.toLocaleLowerCase('es'),
  );
  if (duplicate) {
    return c.json(
      {
        error: 'Ya existe una categoría con ese nombre',
        fieldErrors: [{ path: 'name', message: 'Ya existe una categoría con ese nombre' }],
      },
      409,
    );
  }
  const now = nowIso();
  await updateCategoryRecord(c.env.DB, id, parsed.data.name, now);
  await writeAudit(c.env, c.get('identity').email, 'category.update', 'category', id, null, now);
  return c.json({
    category: mapCategory(
      { ...existing, name: parsed.data.name },
      await countProductsInCategory(c.env.DB, id),
    ),
  });
});

app.delete('/api/categories/:id', async (c) => {
  const id = c.req.param('id');
  const existing = await getCategoryById(c.env.DB, id);
  if (!existing) return c.json({ error: 'Categoría no encontrada' }, 404);
  const productCount = await countProductsInCategory(c.env.DB, id);
  if (productCount > 0) {
    return c.json(
      {
        error: `No se puede eliminar «${existing.name}»: tiene ${productCount} pieza(s). Reasígnalas a otra categoría primero.`,
      },
      409,
    );
  }
  await deleteCategoryRecord(c.env.DB, id);
  await writeAudit(
    c.env,
    c.get('identity').email,
    'category.delete',
    'category',
    id,
    { slug: existing.slug },
    nowIso(),
  );
  return c.json({ ok: true });
});

app.get('/api/export', async (c) => {
  const [categories, productRows, images, contentRows, contentImageRows] = await Promise.all([
    readCategoriesWithCounts(c.env),
    getAdminProducts(c.env.DB),
    getAllProductImages(c.env.DB),
    getSiteContentRows(c.env.DB),
    getContentImages(c.env.DB),
  ]);
  const imagesByProduct = new Map<string, ProductImageRow[]>();
  for (const image of images) {
    const list = imagesByProduct.get(image.product_id) ?? [];
    list.push(image);
    imagesByProduct.set(image.product_id, list);
  }
  const now = nowIso();
  const payload = {
    schemaVersion: 1,
    exportedAt: now,
    categories,
    products: productRows.map((row) => mapAdminProduct(row, imagesByProduct.get(row.id) ?? [])),
    contentImages: contentImageRows.map(mapContentImage),
    siteContent: contentRows.map((row) => {
      let value: unknown = null;
      try {
        value = JSON.parse(row.value_json);
      } catch {
        value = null;
      }
      return { key: row.key, value, updatedAt: row.updated_at };
    }),
  };
  c.header(
    'Content-Disposition',
    `attachment; filename="atelier-otaku-catalogo-${now.slice(0, 10)}.json"`,
  );
  return c.json(payload);
});

app.get('/api/content', async (c) => {
  return c.json(await readAdminContent(c.env));
});

app.put('/api/content', async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = siteContentUpdateInputSchema.safeParse(body);
  if (!parsed.success) {
    return c.json(
      { error: 'Revisa el contenido antes de guardar', fieldErrors: zodFieldIssues(parsed.error) },
      422,
    );
  }
  const { content } = parsed.data;
  const contentImages = await getContentImages(c.env.DB);
  const imagesById = new Map(contentImages.map((image) => [image.id, image]));
  const issues: { path: string; message: string }[] = [];
  for (const [slot, imageId] of [
    ['hero', content.hero.imageId],
    ['about', content.about.imageId],
  ] as const) {
    if (!imageId) continue;
    const image = imagesById.get(imageId);
    if (!image) {
      issues.push({ path: `content.${slot}.imageId`, message: 'La imagen seleccionada no existe' });
    } else if (image.alt_text.trim().length === 0) {
      issues.push({
        path: `content.${slot}.imageId`,
        message: 'La imagen necesita un texto alternativo descriptivo',
      });
    }
  }
  if (issues.length > 0) {
    return c.json({ error: 'Revisa el contenido antes de guardar', fieldErrors: issues }, 422);
  }
  const now = nowIso();
  await upsertSiteContentRows(c.env.DB, [
    { key: 'hero', valueJson: JSON.stringify(content.hero), updatedAt: now },
    { key: 'about', valueJson: JSON.stringify(content.about), updatedAt: now },
    { key: 'commission', valueJson: JSON.stringify(content.commission), updatedAt: now },
    { key: 'social_links', valueJson: JSON.stringify(content.socialLinks), updatedAt: now },
    { key: 'announcement', valueJson: JSON.stringify(content.announcement), updatedAt: now },
  ]);
  await writeAudit(
    c.env,
    c.get('identity').email,
    'content.update',
    'site_content',
    null,
    null,
    now,
  );
  return c.json(await readAdminContent(c.env));
});

app.post('/api/content/images', async (c) => {
  const parsedForm = await parseImageUploadForm(c.req.raw);
  if (!parsedForm.ok) {
    return c.json({ error: parsedForm.error }, parsedForm.status);
  }
  const validated = await validateContentImageUpload(parsedForm.form);
  if (!validated.ok) {
    return c.json(
      validated.fieldErrors
        ? { error: validated.error, fieldErrors: validated.fieldErrors }
        : { error: validated.error },
      validated.status,
    );
  }
  const { meta, uploads } = validated;
  const imageId = crypto.randomUUID();
  const baseKey = contentImageBaseKey(imageId);
  const uploadedKeys: string[] = [];
  try {
    for (const upload of uploads) {
      const key = imageVariantKey(baseKey, upload.width, meta.format);
      await c.env.MEDIA_PUBLIC.put(key, upload.bytes, {
        httpMetadata: {
          contentType: imageFormatForContentType(meta.format),
          cacheControl: 'public, max-age=31536000, immutable',
        },
      });
      uploadedKeys.push(key);
    }
  } catch {
    await c.env.MEDIA_PUBLIC.delete(uploadedKeys).catch(() => undefined);
    return c.json({ error: 'No se pudo guardar la imagen' }, 500);
  }
  const now = nowIso();
  const row: ContentImageRow = {
    id: imageId,
    base_key: baseKey,
    alt_text: meta.altText,
    format: meta.format,
    variant_widths_json: JSON.stringify(meta.variantWidths),
    width: meta.width,
    height: meta.height,
    created_at: now,
  };
  try {
    await insertContentImageRecord(c.env.DB, {
      id: imageId,
      baseKey,
      altText: meta.altText,
      format: meta.format,
      variantWidthsJson: row.variant_widths_json,
      width: meta.width,
      height: meta.height,
      createdAt: now,
    });
  } catch (error) {
    await c.env.MEDIA_PUBLIC.delete(uploadedKeys).catch(() => undefined);
    throw error;
  }
  await writeAudit(
    c.env,
    c.get('identity').email,
    'content.image.add',
    'content_image',
    imageId,
    null,
    now,
  );
  return c.json({ image: mapContentImage(row) }, 201);
});

app.patch('/api/content/images/:id', async (c) => {
  const id = c.req.param('id');
  const existing = await getContentImageById(c.env.DB, id);
  if (!existing) return c.json({ error: 'Imagen no encontrada' }, 404);
  const body = await c.req.json().catch(() => null);
  const parsed = contentImageAltSchema.safeParse(body);
  if (!parsed.success) {
    return c.json(
      { error: 'Revisa el texto alternativo', fieldErrors: zodFieldIssues(parsed.error) },
      422,
    );
  }
  await updateContentImageAltText(c.env.DB, id, parsed.data.altText);
  await writeAudit(
    c.env,
    c.get('identity').email,
    'content.image.update',
    'content_image',
    id,
    null,
    nowIso(),
  );
  return c.json({
    image: mapContentImage({ ...existing, alt_text: parsed.data.altText }),
  });
});

app.delete('/api/content/images/:id', async (c) => {
  const id = c.req.param('id');
  const existing = await getContentImageById(c.env.DB, id);
  if (!existing) return c.json({ error: 'Imagen no encontrada' }, 404);
  const contentRows = await getSiteContentRows(c.env.DB);
  const inUse = contentRows.some((row) => {
    try {
      return jsonContainsImageId(JSON.parse(row.value_json), id);
    } catch {
      return false;
    }
  });
  if (inUse) {
    return c.json(
      { error: 'La imagen está en uso en el contenido. Quita la referencia y guarda antes.' },
      409,
    );
  }
  await deleteContentImageRecord(c.env.DB, id);
  await deleteImageVariants(c.env, [existing]);
  await writeAudit(
    c.env,
    c.get('identity').email,
    'content.image.delete',
    'content_image',
    id,
    null,
    nowIso(),
  );
  return c.json({ ok: true });
});

app.get('/api/commissions', async (c) => {
  const rows = await listCommissions(c.env.DB);
  return c.json({ commissions: rows.map(mapCommission) });
});

app.get('/api/commissions/:id', async (c) => {
  const row = await getCommissionById(c.env.DB, c.req.param('id'));
  if (!row) return c.json({ error: 'Solicitud no encontrada' }, 404);
  return c.json({ commission: mapCommission(row) });
});

app.get('/api/commissions/:id/reference', async (c) => {
  const row = await getCommissionById(c.env.DB, c.req.param('id'));
  if (!row?.reference_image_key) return c.json({ error: 'No encontrada' }, 404);
  const object = await c.env.MEDIA_PRIVATE.get(row.reference_image_key);
  if (!object) return c.json({ error: 'No encontrada' }, 404);
  const headers = new Headers();
  headers.set(
    'Content-Type',
    object.httpMetadata?.contentType ?? contentTypeForKey(row.reference_image_key),
  );
  headers.set('Content-Disposition', 'inline');
  headers.set('X-Content-Type-Options', 'nosniff');
  headers.set('Cache-Control', 'no-store');
  return new Response(object.body, { status: 200, headers });
});

app.patch('/api/commissions/:id', async (c) => {
  const id = c.req.param('id');
  const existing = await getCommissionById(c.env.DB, id);
  if (!existing) return c.json({ error: 'Solicitud no encontrada' }, 404);
  const body = await c.req.json().catch(() => null);
  const parsed = commissionStatusUpdateSchema.safeParse(body);
  if (!parsed.success) return c.json({ error: 'Estado inválido' }, 400);
  const now = nowIso();
  await updateCommissionStatus(c.env.DB, id, parsed.data.status, now);
  const identity = c.get('identity');
  await insertAuditLog(c.env.DB, {
    id: crypto.randomUUID(),
    actorEmail: identity.email,
    action: 'commission.status',
    entityType: 'commission_request',
    entityId: id,
    metadataJson: JSON.stringify({ status: parsed.data.status }),
    createdAt: now,
  });
  return c.json({
    commission: mapCommission({ ...existing, status: parsed.data.status, updated_at: now }),
  });
});

app.delete('/api/commissions/:id', async (c) => {
  const id = c.req.param('id');
  const existing = await getCommissionById(c.env.DB, id);
  if (!existing) return c.json({ error: 'Solicitud no encontrada' }, 404);
  const now = nowIso();
  await deleteCommission(c.env.DB, id);
  if (existing.reference_image_key) {
    try {
      await c.env.MEDIA_PRIVATE.delete(existing.reference_image_key);
    } catch {
      // Best effort; the scheduled cleanup job handles leftovers.
    }
  }
  await insertAuditLog(c.env.DB, {
    id: crypto.randomUUID(),
    actorEmail: c.get('identity').email,
    action: 'commission.delete',
    entityType: 'commission_request',
    entityId: id,
    metadataJson: null,
    createdAt: now,
  });
  return c.json({ ok: true });
});

app.post('/api/commissions/:id/notify', async (c) => {
  const id = c.req.param('id');
  const existing = await getCommissionById(c.env.DB, id);
  if (!existing) return c.json({ error: 'Solicitud no encontrada' }, 404);
  const contactType = existing.contact_type === 'email' ? 'email' : 'instagram';
  const from = c.env.RESEND_FROM_EMAIL?.trim() ?? '';
  const to = c.env.COMMISSION_NOTIFICATION_EMAIL?.trim() ?? '';
  const payload = buildCommissionEmailPayload(
    {
      id: existing.id,
      name: existing.name,
      contact: existing.contact,
      contactType,
      message: existing.message,
      budget: existing.budget,
      createdAt: existing.created_at,
    },
    { from, to },
  );
  const mode = import.meta.env.DEV ? 'local' : 'email';
  if (mode === 'local') {
    try {
      await c.env.MEDIA_PRIVATE.put(`dev-outbox/${id}.json`, JSON.stringify(payload), {
        httpMetadata: { contentType: 'application/json; charset=utf-8' },
      });
    } catch {
      return c.json({ error: 'No se pudo guardar el aviso en el outbox local' }, 500);
    }
  } else {
    if (from.length === 0 || to.length === 0) {
      return c.json({ error: 'El envío de email no está configurado' }, 503);
    }
    const result = await sendCommissionEmail(payload, c.env.RESEND_API_KEY);
    if (!result.ok) {
      return c.json({ error: result.error ?? 'No se pudo reenviar el aviso' }, 502);
    }
  }
  await insertAuditLog(c.env.DB, {
    id: crypto.randomUUID(),
    actorEmail: c.get('identity').email,
    action: 'commission.notify',
    entityType: 'commission_request',
    entityId: id,
    metadataJson: JSON.stringify({ mode }),
    createdAt: nowIso(),
  });
  return c.json({ ok: true, mode });
});

app.post('/api/maintenance/run', async (c) => {
  const now = nowIso();
  const result = await runMaintenance(c.env, Date.now());
  await writeAudit(
    c.env,
    c.get('identity').email,
    'maintenance.run',
    'maintenance',
    null,
    {
      backupKey: result.backupKey,
      backupsDeleted: result.backupsDeleted,
      snapshotsDeleted: result.snapshotsDeleted,
    },
    now,
  );
  return c.json({ ok: true, result });
});

app.post('/api/publish', async (c) => {
  const requestedAt = nowIso();
  const built = await buildPublishedSnapshotFromDb(c.env.DB, requestedAt);
  if (!built.ok) {
    return c.json({ error: 'Hay errores de validación', errors: built.errors }, 422);
  }
  const snapshot = built.snapshot;
  const snapshotKey = snapshotKeyForRevision(snapshot.revision);
  await c.env.MEDIA_PUBLIC.put(snapshotKey, JSON.stringify(snapshot), {
    httpMetadata: {
      contentType: 'application/json; charset=utf-8',
      cacheControl: 'public, max-age=31536000, immutable',
    },
  });
  await c.env.MEDIA_PUBLIC.put(
    'current.json',
    JSON.stringify({
      revision: snapshot.revision,
      snapshotKey,
      publishedAt: snapshot.publishedAt,
    }),
    {
      httpMetadata: {
        contentType: 'application/json; charset=utf-8',
        cacheControl: 'no-store',
      },
    },
  );

  let status = 'requested';
  let note: string | null = null;
  if (!import.meta.env.DEV) {
    if (!c.env.DEPLOY_HOOK_URL) {
      status = 'hook_failed';
      note = 'DEPLOY_HOOK_URL no configurado';
    } else {
      try {
        const response = await fetch(c.env.DEPLOY_HOOK_URL, { method: 'POST' });
        if (!response.ok) {
          status = 'hook_failed';
          note = `Deploy hook respondió ${response.status}`;
        }
      } catch (error) {
        status = 'hook_failed';
        note = error instanceof Error ? error.message : 'Error al llamar al deploy hook';
      }
    }
  }

  const eventId = crypto.randomUUID();
  const identity = c.get('identity');
  await insertPublishEvent(c.env.DB, {
    id: eventId,
    actorEmail: identity.email,
    snapshotKey,
    snapshotRevision: snapshot.revision,
    requestedAt,
    status,
    confirmedAt: null,
    note,
  });
  await insertAuditLog(c.env.DB, {
    id: crypto.randomUUID(),
    actorEmail: identity.email,
    action: 'snapshot.publish',
    entityType: 'site_snapshot',
    entityId: snapshot.revision,
    metadataJson: JSON.stringify({ snapshotKey, status }),
    createdAt: requestedAt,
  });

  const failed = status === 'hook_failed';
  return c.json(
    {
      ...(failed
        ? {
            error:
              'No se pudo iniciar el despliegue. La web anterior sigue activa; revisa Workers Builds y vuelve a intentarlo.',
          }
        : {}),
      ok: !failed,
      snapshot: {
        revision: snapshot.revision,
        publishedAt: snapshot.publishedAt,
        snapshotKey,
      },
      event: {
        id: eventId,
        actorEmail: identity.email,
        snapshotKey,
        snapshotRevision: snapshot.revision,
        requestedAt,
        status,
        confirmedAt: null,
        note,
      },
    },
    failed ? 502 : 201,
  );
});

app.get('/api/publish/status', async (c) => {
  return c.json({ publish: await computePublishState(c.env) });
});

if (import.meta.env.DEV) {
  app.get('/dev/snapshot', async (c) => {
    if (!isLocalRequestUrl(c.req.url)) return c.json({ error: 'No encontrado' }, 404);
    const pointer = await readCurrentPointer(c.env);
    if (pointer) {
      const snapshot = await readPublishedSnapshot(c.env);
      if (snapshot) {
        return new Response(JSON.stringify(snapshot), {
          status: 200,
          headers: {
            'Content-Type': 'application/json; charset=utf-8',
            'Cache-Control': 'no-store',
          },
        });
      }
    }
    const built = await buildPublishedSnapshotFromDb(c.env.DB, nowIso());
    if (!built.ok) {
      return c.json({ error: 'No se pudo construir el snapshot', errors: built.errors }, 500);
    }
    return new Response(JSON.stringify(built.snapshot), {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
      },
    });
  });

  app.get('/dev/media/*', async (c) => {
    if (!isLocalRequestUrl(c.req.url)) return c.json({ error: 'No encontrado' }, 404);
    const key = decodeURIComponent(c.req.path.slice('/dev/media/'.length));
    if (!key || key.includes('..') || key.startsWith('/')) {
      return c.json({ error: 'No encontrado' }, 404);
    }
    const object = await c.env.MEDIA_PUBLIC.get(key);
    if (!object) return c.json({ error: 'No encontrado' }, 404);
    const headers = new Headers();
    headers.set('Content-Type', object.httpMetadata?.contentType ?? contentTypeForKey(key));
    headers.set('Cache-Control', 'public, max-age=31536000, immutable');
    headers.set('X-Content-Type-Options', 'nosniff');
    return new Response(object.body, { status: 200, headers });
  });

  app.get('/dev/outbox', async (c) => {
    if (!isLocalRequestUrl(c.req.url)) return c.json({ error: 'No encontrado' }, 404);
    try {
      const listed = await c.env.MEDIA_PRIVATE.list({ prefix: 'dev-outbox/', limit: 100 });
      const messages: Record<string, unknown>[] = [];
      for (const object of listed.objects) {
        const file = await c.env.MEDIA_PRIVATE.get(object.key);
        if (!file) continue;
        try {
          const data = await file.json<Record<string, unknown>>();
          messages.push({
            ...data,
            id: object.key.slice('dev-outbox/'.length).replace(/\.json$/, ''),
            uploadedAt: object.uploaded ? object.uploaded.toISOString() : null,
          });
        } catch {
          // Ignore malformed local outbox files.
        }
      }
      messages.sort((a, b) => String(b.uploadedAt ?? '').localeCompare(String(a.uploadedAt ?? '')));
      return c.json({ messages });
    } catch {
      return c.json({ error: 'No se pudo leer el outbox local' }, 500);
    }
  });
}

app.onError((error, c) => {
  console.error(error);
  return c.json({ error: 'Error interno' }, 500);
});

app.notFound((c) => {
  if (c.req.path.startsWith('/api/') || c.req.path.startsWith('/dev/')) {
    return c.json({ error: 'No encontrado' }, 404);
  }
  return c.text('No encontrado', 404);
});

export default {
  fetch: (request: Request, env: AppEnv, ctx: ExecutionContext) => app.fetch(request, env, ctx),
  scheduled: (controller: ScheduledController, env: AppEnv, ctx: ExecutionContext): void => {
    ctx.waitUntil(
      runMaintenance(env, controller.scheduledTime || Date.now())
        .then((result) => {
          console.log(
            'Mantenimiento completado',
            JSON.stringify({
              backupKey: result.backupKey,
              backupsDeleted: result.backupsDeleted,
              snapshotsDeleted: result.snapshotsDeleted,
            }),
          );
        })
        .catch((error: unknown) => {
          console.error(
            'Mantenimiento programado falló',
            error instanceof Error ? error.name : 'error',
          );
        }),
    );
  },
} satisfies ExportedHandler<AppEnv>;
