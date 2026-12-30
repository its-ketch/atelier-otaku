import { existsSync, rmSync } from 'node:fs';
import { contentImageBaseKey, productImageBaseKey } from '../packages/shared/src/index.ts';
import { FIXTURE_SNAPSHOT_PUBLISHED_AT, listFixtureMedia, loadFixtures } from './lib/fixtures.mjs';
import { executeSql, migrate, repoRoot, sqlValue, uploadLocalR2Object } from './lib/local-db.mjs';

function buildSeedSql(fixtures) {
  const statements = [
    'DELETE FROM publish_events;',
    'DELETE FROM audit_log;',
    'DELETE FROM commission_requests;',
    'DELETE FROM site_content;',
    'DELETE FROM content_images;',
    'DELETE FROM product_images;',
    'DELETE FROM products;',
    'DELETE FROM categories;',
  ];
  const now = FIXTURE_SNAPSHOT_PUBLISHED_AT;
  const categoryBySlug = new Map(fixtures.categories.map((category) => [category.slug, category]));

  for (const category of fixtures.categories) {
    statements.push(
      `INSERT INTO categories (id, slug, name, position, created_at, updated_at) VALUES (${[
        sqlValue(category.id),
        sqlValue(category.slug),
        sqlValue(category.name),
        sqlValue(category.position),
        sqlValue(now),
        sqlValue(now),
      ].join(', ')});`,
    );
  }

  for (const product of fixtures.products) {
    const category = categoryBySlug.get(product.categorySlug);
    if (!category) throw new Error(`Unknown fixture category ${product.categorySlug}`);
    statements.push(
      `INSERT INTO products (id, slug, title, description, price_cents, currency, category_id, status, availability, is_featured, wallapop_url, instagram_url, materials, dimensions, care, published_at, sold_at, created_at, updated_at) VALUES (${[
        sqlValue(product.id),
        sqlValue(product.slug),
        sqlValue(product.title),
        sqlValue(product.description),
        sqlValue(product.priceCents),
        sqlValue('EUR'),
        sqlValue(category.id),
        sqlValue(product.status),
        sqlValue(product.availability),
        sqlValue(product.isFeatured),
        sqlValue(product.wallapopUrl),
        sqlValue(product.instagramUrl),
        sqlValue(product.materials),
        sqlValue(product.dimensions),
        sqlValue(product.care),
        sqlValue(product.publishedAt),
        sqlValue(product.soldAt),
        sqlValue(product.createdAt),
        sqlValue(product.updatedAt),
      ].join(', ')});`,
    );

    for (const image of product.images) {
      const baseKey = productImageBaseKey(product.id, image.id);
      statements.push(
        `INSERT INTO product_images (id, product_id, base_key, alt_text, format, variant_widths_json, width, height, position, created_at) VALUES (${[
          sqlValue(image.id),
          sqlValue(product.id),
          sqlValue(baseKey),
          sqlValue(image.altText),
          sqlValue(image.format),
          sqlValue(JSON.stringify(image.variantWidths)),
          sqlValue(image.width),
          sqlValue(image.height),
          sqlValue(image.position),
          sqlValue(product.createdAt),
        ].join(', ')});`,
      );
    }
  }

  for (const image of fixtures.contentImages) {
    statements.push(
      `INSERT INTO content_images (id, base_key, alt_text, format, variant_widths_json, width, height, created_at) VALUES (${[
        sqlValue(image.id),
        sqlValue(contentImageBaseKey(image.id)),
        sqlValue(image.altText),
        sqlValue(image.format),
        sqlValue(JSON.stringify(image.variantWidths)),
        sqlValue(image.width),
        sqlValue(image.height),
        sqlValue(image.createdAt),
      ].join(', ')});`,
    );
  }

  const contentEntries = [
    ['hero', fixtures.siteContent.hero],
    ['about', fixtures.siteContent.about],
    ['commission', fixtures.siteContent.commission],
    ['social_links', fixtures.siteContent.social_links],
    ['announcement', fixtures.siteContent.announcement],
  ];
  for (const [key, value] of contentEntries) {
    statements.push(
      `INSERT INTO site_content (key, value_json, updated_at) VALUES (${[
        sqlValue(key),
        sqlValue(JSON.stringify(value)),
        sqlValue(now),
      ].join(', ')});`,
    );
  }

  return `${statements.join('\n')}\n`;
}

async function seed() {
  const fixtures = await loadFixtures();
  await executeSql(buildSeedSql(fixtures), 'seed.sql');

  const media = listFixtureMedia(fixtures);
  let uploaded = 0;
  for (const item of media) {
    if (!existsSync(item.filePath)) {
      throw new Error(`Missing fixture media file: ${item.filePath}`);
    }
    uploadLocalR2Object({
      key: item.key,
      filePath: item.filePath,
      contentType: item.contentType,
    });
    uploaded += 1;
  }
  console.log(
    `Seeded ${fixtures.products.length} products, ${fixtures.categories.length} categories and ${uploaded} media objects.`,
  );
}

const command = process.argv[2];
try {
  if (command === 'migrate') {
    migrate();
  } else if (command === 'seed') {
    await seed();
  } else if (command === 'reset') {
    rmSync(`${repoRoot}.wrangler`, { recursive: true, force: true });
    migrate();
    await seed();
  } else {
    console.error('Usage: node scripts/db.mjs <migrate|seed|reset>');
    process.exit(1);
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
}
