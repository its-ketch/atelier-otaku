export interface CategoryRow {
  id: string;
  slug: string;
  name: string;
  position: number;
}

export interface ProductRow {
  id: string;
  slug: string;
  title: string;
  description: string;
  price_cents: number;
  currency: string;
  category_id: string;
  status: string;
  availability: string;
  is_featured: number;
  wallapop_url: string | null;
  instagram_url: string | null;
  materials: string | null;
  dimensions: string | null;
  care: string | null;
  published_at: string | null;
  sold_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface AdminProductRow extends ProductRow {
  category_name: string;
  category_slug: string;
}

export interface ProductImageRow {
  id: string;
  product_id: string;
  base_key: string;
  alt_text: string;
  format: string;
  variant_widths_json: string;
  width: number | null;
  height: number | null;
  position: number;
  created_at: string;
}

export interface ContentImageRow {
  id: string;
  base_key: string;
  alt_text: string;
  format: string;
  variant_widths_json: string;
  width: number | null;
  height: number | null;
  created_at: string;
}

export interface SiteContentRow {
  key: string;
  value_json: string;
  updated_at: string;
}

export interface CommissionRow {
  id: string;
  name: string;
  contact: string;
  contact_type: string;
  message: string;
  budget: string | null;
  reference_image_key: string | null;
  status: string;
  consent_at: string;
  created_at: string;
  updated_at: string;
}

export interface PublishEventRow {
  id: string;
  actor_email: string;
  snapshot_key: string;
  snapshot_revision: string;
  requested_at: string;
  status: string;
  confirmed_at: string | null;
  note: string | null;
}

export interface AuditLogInput {
  id: string;
  actorEmail: string;
  action: string;
  entityType: string;
  entityId: string | null;
  metadataJson: string | null;
  createdAt: string;
}

export async function getCategories(db: D1Database): Promise<CategoryRow[]> {
  const { results } = await db
    .prepare('SELECT id, slug, name, position FROM categories ORDER BY position ASC, id ASC')
    .all<CategoryRow>();
  return results;
}

export async function getCategoryById(db: D1Database, id: string): Promise<CategoryRow | null> {
  const row = await db
    .prepare('SELECT id, slug, name, position FROM categories WHERE id = ?')
    .bind(id)
    .first<CategoryRow>();
  return row ?? null;
}

export interface CategoryCountRow extends CategoryRow {
  product_count: number;
}

export async function getCategoriesWithProductCounts(db: D1Database): Promise<CategoryCountRow[]> {
  const { results } = await db
    .prepare(
      `SELECT c.id, c.slug, c.name, c.position, COUNT(p.id) AS product_count
       FROM categories c
       LEFT JOIN products p ON p.category_id = c.id
       GROUP BY c.id, c.slug, c.name, c.position
       ORDER BY c.position ASC, c.id ASC`,
    )
    .all<CategoryCountRow>();
  return results;
}

export async function getCategorySlugs(db: D1Database): Promise<string[]> {
  const { results } = await db
    .prepare('SELECT slug FROM categories ORDER BY slug ASC')
    .all<{ slug: string }>();
  return results.map((row) => row.slug);
}

export async function countProductsInCategory(db: D1Database, categoryId: string): Promise<number> {
  const row = await db
    .prepare('SELECT COUNT(*) AS count FROM products WHERE category_id = ?')
    .bind(categoryId)
    .first<{ count: number }>();
  return Number(row?.count ?? 0);
}

export async function insertCategoryRecord(
  db: D1Database,
  category: { id: string; slug: string; name: string; position: number; now: string },
): Promise<void> {
  await db
    .prepare(
      `INSERT INTO categories (id, slug, name, position, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
    )
    .bind(category.id, category.slug, category.name, category.position, category.now, category.now)
    .run();
}

export async function updateCategoryRecord(
  db: D1Database,
  id: string,
  name: string,
  updatedAt: string,
): Promise<void> {
  await db
    .prepare('UPDATE categories SET name = ?, updated_at = ? WHERE id = ?')
    .bind(name, updatedAt, id)
    .run();
}

export async function updateCategoryPositions(
  db: D1Database,
  categoryIds: readonly string[],
  updatedAt: string,
): Promise<void> {
  if (categoryIds.length === 0) return;
  const statements = categoryIds.map((id, position) =>
    db
      .prepare('UPDATE categories SET position = ?, updated_at = ? WHERE id = ?')
      .bind(position, updatedAt, id),
  );
  await db.batch(statements);
}

export async function deleteCategoryRecord(db: D1Database, id: string): Promise<void> {
  await db.prepare('DELETE FROM categories WHERE id = ?').bind(id).run();
}

export async function getPublishedProducts(db: D1Database): Promise<ProductRow[]> {
  const { results } = await db
    .prepare("SELECT * FROM products WHERE status = 'published' ORDER BY id ASC")
    .all<ProductRow>();
  return results;
}

export async function getAdminProducts(db: D1Database): Promise<AdminProductRow[]> {
  const { results } = await db
    .prepare(
      `SELECT p.*, c.name AS category_name, c.slug AS category_slug
       FROM products p
       JOIN categories c ON c.id = p.category_id
       ORDER BY p.updated_at DESC, p.id ASC`,
    )
    .all<AdminProductRow>();
  return results;
}

export async function getAdminProductById(
  db: D1Database,
  id: string,
): Promise<AdminProductRow | null> {
  const row = await db
    .prepare(
      `SELECT p.*, c.name AS category_name, c.slug AS category_slug
       FROM products p
       JOIN categories c ON c.id = p.category_id
       WHERE p.id = ?`,
    )
    .bind(id)
    .first<AdminProductRow>();
  return row ?? null;
}

export async function getProductSlugs(db: D1Database): Promise<string[]> {
  const { results } = await db.prepare('SELECT slug FROM products ORDER BY slug ASC').all<{
    slug: string;
  }>();
  return results.map((row) => row.slug);
}

export async function getOtherProductSlugs(db: D1Database, excludeId: string): Promise<string[]> {
  const { results } = await db
    .prepare('SELECT slug FROM products WHERE id != ? ORDER BY slug ASC')
    .bind(excludeId)
    .all<{ slug: string }>();
  return results.map((row) => row.slug);
}

export interface ProductRecordInput {
  id: string;
  slug: string;
  title: string;
  description: string;
  priceCents: number;
  currency: string;
  categoryId: string;
  status: string;
  availability: string;
  isFeatured: boolean;
  wallapopUrl: string | null;
  instagramUrl: string | null;
  materials: string | null;
  dimensions: string | null;
  care: string | null;
  publishedAt: string | null;
  soldAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export async function insertProductRecord(db: D1Database, product: ProductRecordInput) {
  await db
    .prepare(
      `INSERT INTO products
       (id, slug, title, description, price_cents, currency, category_id, status, availability,
        is_featured, wallapop_url, instagram_url, materials, dimensions, care, published_at,
        sold_at, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      product.id,
      product.slug,
      product.title,
      product.description,
      product.priceCents,
      product.currency,
      product.categoryId,
      product.status,
      product.availability,
      product.isFeatured ? 1 : 0,
      product.wallapopUrl,
      product.instagramUrl,
      product.materials,
      product.dimensions,
      product.care,
      product.publishedAt,
      product.soldAt,
      product.createdAt,
      product.updatedAt,
    )
    .run();
}

export async function updateProductRecord(db: D1Database, product: ProductRecordInput) {
  await db
    .prepare(
      `UPDATE products
       SET slug = ?, title = ?, description = ?, price_cents = ?, category_id = ?, status = ?,
           availability = ?, is_featured = ?, wallapop_url = ?, instagram_url = ?, materials = ?,
           dimensions = ?, care = ?, published_at = ?, sold_at = ?, updated_at = ?
       WHERE id = ?`,
    )
    .bind(
      product.slug,
      product.title,
      product.description,
      product.priceCents,
      product.categoryId,
      product.status,
      product.availability,
      product.isFeatured ? 1 : 0,
      product.wallapopUrl,
      product.instagramUrl,
      product.materials,
      product.dimensions,
      product.care,
      product.publishedAt,
      product.soldAt,
      product.updatedAt,
      product.id,
    )
    .run();
}

export async function deleteProductRecord(db: D1Database, id: string): Promise<void> {
  await db.prepare('DELETE FROM products WHERE id = ?').bind(id).run();
}

export async function touchProductUpdatedAt(
  db: D1Database,
  id: string,
  updatedAt: string,
): Promise<void> {
  await db.prepare('UPDATE products SET updated_at = ? WHERE id = ?').bind(updatedAt, id).run();
}

export async function getProductImages(db: D1Database): Promise<ProductImageRow[]> {
  const { results } = await db
    .prepare(
      `SELECT pi.* FROM product_images pi
       JOIN products p ON p.id = pi.product_id
       WHERE p.status = 'published'
       ORDER BY pi.product_id ASC, pi.position ASC, pi.id ASC`,
    )
    .all<ProductImageRow>();
  return results;
}

export async function getAllProductImages(db: D1Database): Promise<ProductImageRow[]> {
  const { results } = await db
    .prepare('SELECT * FROM product_images ORDER BY product_id ASC, position ASC, id ASC')
    .all<ProductImageRow>();
  return results;
}

export async function getProductImagesForProduct(
  db: D1Database,
  productId: string,
): Promise<ProductImageRow[]> {
  const { results } = await db
    .prepare(
      'SELECT * FROM product_images WHERE product_id = ? ORDER BY position ASC, created_at ASC, id ASC',
    )
    .bind(productId)
    .all<ProductImageRow>();
  return results;
}

export async function getProductImageById(
  db: D1Database,
  productId: string,
  imageId: string,
): Promise<ProductImageRow | null> {
  const row = await db
    .prepare('SELECT * FROM product_images WHERE product_id = ? AND id = ?')
    .bind(productId, imageId)
    .first<ProductImageRow>();
  return row ?? null;
}

export interface ProductImageRecordInput {
  id: string;
  productId: string;
  baseKey: string;
  altText: string;
  format: string;
  variantWidthsJson: string;
  width: number | null;
  height: number | null;
  position: number;
  createdAt: string;
}

export async function insertProductImageRecord(
  db: D1Database,
  image: ProductImageRecordInput,
): Promise<void> {
  await db
    .prepare(
      `INSERT INTO product_images
       (id, product_id, base_key, alt_text, format, variant_widths_json, width, height, position, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      image.id,
      image.productId,
      image.baseKey,
      image.altText,
      image.format,
      image.variantWidthsJson,
      image.width,
      image.height,
      image.position,
      image.createdAt,
    )
    .run();
}

export async function updateProductImageAltText(
  db: D1Database,
  productId: string,
  imageId: string,
  altText: string,
): Promise<void> {
  await db
    .prepare('UPDATE product_images SET alt_text = ? WHERE product_id = ? AND id = ?')
    .bind(altText, productId, imageId)
    .run();
}

export async function deleteProductImageRecord(
  db: D1Database,
  productId: string,
  imageId: string,
): Promise<void> {
  await db
    .prepare('DELETE FROM product_images WHERE product_id = ? AND id = ?')
    .bind(productId, imageId)
    .run();
}

export async function updateProductImagePositions(
  db: D1Database,
  productId: string,
  imageIds: readonly string[],
): Promise<void> {
  if (imageIds.length === 0) return;
  const statements = imageIds.map((imageId, position) =>
    db
      .prepare('UPDATE product_images SET position = ? WHERE product_id = ? AND id = ?')
      .bind(position, productId, imageId),
  );
  await db.batch(statements);
}

export async function getContentImages(db: D1Database): Promise<ContentImageRow[]> {
  const { results } = await db
    .prepare('SELECT * FROM content_images ORDER BY id ASC')
    .all<ContentImageRow>();
  return results;
}

export async function getSiteContentRows(db: D1Database): Promise<SiteContentRow[]> {
  const { results } = await db
    .prepare('SELECT key, value_json, updated_at FROM site_content ORDER BY key ASC')
    .all<SiteContentRow>();
  return results;
}

export interface SiteContentWriteInput {
  key: string;
  valueJson: string;
  updatedAt: string;
}

export async function upsertSiteContentRows(
  db: D1Database,
  rows: readonly SiteContentWriteInput[],
): Promise<void> {
  if (rows.length === 0) return;
  const statements = rows.map((row) =>
    db
      .prepare(
        `INSERT INTO site_content (key, value_json, updated_at)
         VALUES (?, ?, ?)
         ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at`,
      )
      .bind(row.key, row.valueJson, row.updatedAt),
  );
  await db.batch(statements);
}

export async function getContentImageById(
  db: D1Database,
  id: string,
): Promise<ContentImageRow | null> {
  const row = await db
    .prepare('SELECT * FROM content_images WHERE id = ?')
    .bind(id)
    .first<ContentImageRow>();
  return row ?? null;
}

export interface ContentImageRecordInput {
  id: string;
  baseKey: string;
  altText: string;
  format: string;
  variantWidthsJson: string;
  width: number | null;
  height: number | null;
  createdAt: string;
}

export async function insertContentImageRecord(
  db: D1Database,
  image: ContentImageRecordInput,
): Promise<void> {
  await db
    .prepare(
      `INSERT INTO content_images
       (id, base_key, alt_text, format, variant_widths_json, width, height, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      image.id,
      image.baseKey,
      image.altText,
      image.format,
      image.variantWidthsJson,
      image.width,
      image.height,
      image.createdAt,
    )
    .run();
}

export async function updateContentImageAltText(
  db: D1Database,
  id: string,
  altText: string,
): Promise<void> {
  await db.prepare('UPDATE content_images SET alt_text = ? WHERE id = ?').bind(altText, id).run();
}

export async function deleteContentImageRecord(db: D1Database, id: string): Promise<void> {
  await db.prepare('DELETE FROM content_images WHERE id = ?').bind(id).run();
}

export async function getProductCountsByStatus(db: D1Database): Promise<Record<string, number>> {
  const { results } = await db
    .prepare('SELECT status, COUNT(*) AS count FROM products GROUP BY status')
    .all<{ status: string; count: number }>();
  const counts: Record<string, number> = {};
  for (const row of results) counts[row.status] = Number(row.count);
  return counts;
}

export async function getProductCountsByAvailability(
  db: D1Database,
): Promise<Record<string, number>> {
  const { results } = await db
    .prepare('SELECT availability, COUNT(*) AS count FROM products GROUP BY availability')
    .all<{ availability: string; count: number }>();
  const counts: Record<string, number> = {};
  for (const row of results) counts[row.availability] = Number(row.count);
  return counts;
}

export async function getCommissionCountsByStatus(db: D1Database): Promise<Record<string, number>> {
  const { results } = await db
    .prepare('SELECT status, COUNT(*) AS count FROM commission_requests GROUP BY status')
    .all<{ status: string; count: number }>();
  const counts: Record<string, number> = {};
  for (const row of results) counts[row.status] = Number(row.count);
  return counts;
}

export async function listCommissions(db: D1Database): Promise<CommissionRow[]> {
  const { results } = await db
    .prepare('SELECT * FROM commission_requests ORDER BY created_at DESC, id DESC')
    .all<CommissionRow>();
  return results;
}

export async function getCommissionById(db: D1Database, id: string): Promise<CommissionRow | null> {
  const row = await db
    .prepare('SELECT * FROM commission_requests WHERE id = ?')
    .bind(id)
    .first<CommissionRow>();
  return row ?? null;
}

export async function updateCommissionStatus(
  db: D1Database,
  id: string,
  status: string,
  updatedAt: string,
): Promise<void> {
  await db
    .prepare('UPDATE commission_requests SET status = ?, updated_at = ? WHERE id = ?')
    .bind(status, updatedAt, id)
    .run();
}

export async function deleteCommission(db: D1Database, id: string): Promise<void> {
  await db.prepare('DELETE FROM commission_requests WHERE id = ?').bind(id).run();
}

export async function getLatestPublishEvent(db: D1Database): Promise<PublishEventRow | null> {
  const row = await db
    .prepare('SELECT * FROM publish_events ORDER BY requested_at DESC, id DESC LIMIT 1')
    .first<PublishEventRow>();
  return row ?? null;
}

export interface PublishEventInput {
  id: string;
  actorEmail: string;
  snapshotKey: string;
  snapshotRevision: string;
  requestedAt: string;
  status: string;
  confirmedAt: string | null;
  note: string | null;
}

export async function insertPublishEvent(db: D1Database, event: PublishEventInput): Promise<void> {
  await db
    .prepare(
      `INSERT INTO publish_events
       (id, actor_email, snapshot_key, snapshot_revision, requested_at, status, confirmed_at, note)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      event.id,
      event.actorEmail,
      event.snapshotKey,
      event.snapshotRevision,
      event.requestedAt,
      event.status,
      event.confirmedAt,
      event.note,
    )
    .run();
}

export async function updatePublishEvent(
  db: D1Database,
  id: string,
  changes: { status: string; confirmedAt: string | null; note: string | null },
): Promise<void> {
  await db
    .prepare('UPDATE publish_events SET status = ?, confirmed_at = ?, note = ? WHERE id = ?')
    .bind(changes.status, changes.confirmedAt, changes.note, id)
    .run();
}

export async function insertAuditLog(db: D1Database, entry: AuditLogInput): Promise<void> {
  await db
    .prepare(
      `INSERT INTO audit_log (id, actor_email, action, entity_type, entity_id, metadata_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      entry.id,
      entry.actorEmail,
      entry.action,
      entry.entityType,
      entry.entityId,
      entry.metadataJson,
      entry.createdAt,
    )
    .run();
}
