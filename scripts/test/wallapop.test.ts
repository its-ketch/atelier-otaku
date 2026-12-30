import assert from 'node:assert/strict';
import test from 'node:test';
import sharp from 'sharp';
import { inspectImageHeader } from '../../packages/shared/src/index.ts';
import {
  deterministicUuid,
  extractNextData,
  inferCategorySlug,
  mergeItemPage,
  needsItemPage,
  normaliseWallapopItem,
  parseApiPage,
  parseItemPage,
  parseProfilePage,
  prepareCatalog,
  validateOverrides,
} from '../lib/wallapop.mjs';
import { processImageBuffer } from '../lib/wallapop-images.mjs';

const CATEGORIES = new Map([
  [
    'pendientes',
    { id: 'b1000001-0000-4000-8000-000000000001', slug: 'pendientes', name: 'Pendientes' },
  ],
  ['llaveros', { id: 'b1000002-0000-4000-8000-000000000002', slug: 'llaveros', name: 'Llaveros' }],
  ['otros', { id: 'b1000003-0000-4000-8000-000000000003', slug: 'otros', name: 'Otros' }],
]);

function image(id, slugPath = id) {
  return {
    id,
    urls: {
      small: `https://cdn.wallapop.com/images/small/${slugPath}.jpg?pictureSize=W320`,
      medium: `https://cdn.wallapop.com/images/medium/${slugPath}.jpg?pictureSize=640`,
      big: `https://cdn.wallapop.com/images/big/${slugPath}.jpg?pictureSize=W800`,
    },
  };
}

function rawItem(overrides = {}) {
  return {
    id: 'item000001',
    title: 'Pendientes de prueba',
    description: 'Descripción de prueba',
    categoryId: 12465,
    slug: 'pendientes-de-prueba-123456',
    images: [image('img1'), image('img2')],
    price: { amount: 12.5, currency: 'EUR' },
    isReserved: false,
    ...overrides,
  };
}

test('extractNextData and parseProfilePage read the SSR payload', () => {
  const nextData = {
    props: {
      pageProps: {
        user: { id: 'user123456' },
        userStats: { counters: { publish: 2 } },
        publishedItems: {
          meta: { next: 'next-token' },
          data: [rawItem({ images: Array.from({ length: 10 }, (_, i) => image(`img${i}`)) })],
        },
      },
    },
  };
  const html = `<html><script id="__NEXT_DATA__" type="application/json">${JSON.stringify(nextData)}</script></html>`;
  const parsed = parseProfilePage(html);
  assert.equal(parsed.userId, 'user123456');
  assert.equal(parsed.next, 'next-token');
  assert.equal(parsed.publishedCount, 2);
  assert.equal(parsed.items.length, 1);
  const item = parsed.items[0];
  assert.equal(item.priceCents, 1250);
  assert.equal(item.wallapopUrl, 'https://es.wallapop.com/item/pendientes-de-prueba-123456');
  assert.equal(item.availability, 'available');
  assert.equal(item.images.length, 8);
  assert.equal(item.totalImageCount, 10);
  assert.match(item.images[0].url, /cdn\.wallapop\.com/);
});

test('SSR and item parsing fail clearly on missing or unexpected data', () => {
  assert.throws(() => extractNextData('<html>bloqueado</html>'), /__NEXT_DATA__/);
  assert.throws(() => parseProfilePage('<html></html>'), /__NEXT_DATA__/);
  const noUser = {
    props: { pageProps: { publishedItems: { data: [] } } },
  };
  assert.throws(
    () => parseProfilePage(`<script id="__NEXT_DATA__">${JSON.stringify(noUser)}</script>`),
    /ID de usuario/,
  );
});

test('normaliseWallapopItem validates URLs, prices and reserved state', () => {
  const reserved = normaliseWallapopItem(rawItem({ isReserved: true }));
  assert.equal(reserved.availability, 'reserved');
  assert.throws(
    () =>
      normaliseWallapopItem(
        rawItem({ images: [{ urls: { medium: 'https://evil.example/image.jpg' } }] }),
      ),
    /URL de Wallapop no permitida/,
  );
  assert.throws(
    () => normaliseWallapopItem(rawItem({ price: { amount: 0, currency: 'EUR' } })),
    /rango/,
  );
  assert.throws(
    () => normaliseWallapopItem(rawItem({ price: { amount: 10, currency: 'USD' } })),
    /Moneda/,
  );
  assert.throws(() => normaliseWallapopItem(rawItem({ title: 'x'.repeat(141) })), /140/);
});

test('API page and item page shapes are normalised and can be merged', () => {
  const api = parseApiPage({
    data: [
      {
        id: 'apiitem0001',
        title: 'Llavero API',
        description: 'Desc',
        category_id: '18000',
        slug: 'llavero-api-123',
        images: [image('apiimg1')],
        price: { amount: 6, currency: 'EUR' },
        reserved: true,
      },
    ],
    meta: { next: 'token-2' },
  });
  assert.equal(api.next, 'token-2');
  assert.equal(api.items[0].wallapopId, 'apiitem0001');
  assert.equal(api.items[0].availability, 'reserved');

  const itemPageData = {
    props: {
      pageProps: {
        item: {
          id: 'pageitem001',
          title: { original: 'Pendientes página' },
          description: { original: 'Descripción completa' },
          slug: 'pendientes-pagina-123',
          images: [image('pageimg1')],
          price: { amount: 9, currency: 'EUR' },
        },
      },
    },
  };
  const itemHtml = `<script id="__NEXT_DATA__" type="application/json">${JSON.stringify(itemPageData)}</script>`;
  const itemPage = parseItemPage(itemHtml);
  const incomplete = {
    id: 'pageitem001',
    title: 'Pendientes página',
    images: [],
    price: { amount: 9, currency: 'EUR' },
    slug: 'pendientes-pagina-123',
    isReserved: false,
  };
  assert.equal(needsItemPage(incomplete), true);
  const merged = mergeItemPage(incomplete, itemPage);
  assert.equal(needsItemPage(merged), false);
  const normalised = normaliseWallapopItem(merged);
  assert.equal(normalised.description, 'Descripción completa');
  assert.equal(normalised.images.length, 1);
});

test('category inference and overrides are validated and applied', () => {
  const item = normaliseWallapopItem(rawItem({ title: 'Pendientes arcoíris' }));
  const keychain = normaliseWallapopItem(
    rawItem({ id: 'item000002', title: 'Llavero Digimon', slug: 'llavero-digimon-1' }),
  );
  const other = normaliseWallapopItem(
    rawItem({ id: 'item000003', title: 'Figura decorativa', slug: 'figura-decorativa-1' }),
  );
  assert.equal(inferCategorySlug(item).slug, 'pendientes');
  assert.equal(inferCategorySlug(keychain).slug, 'llaveros');
  assert.equal(inferCategorySlug(other).slug, 'otros');

  const overrides = validateOverrides(
    {
      items: {
        [other.wallapopId]: { categorySlug: 'llaveros', isFeatured: true, altText: 'Figura' },
        [keychain.wallapopId]: { exclude: true },
      },
    },
    { categorySlugs: [...CATEGORIES.keys()] },
  );
  assert.throws(
    () =>
      validateOverrides(
        { items: { item000003: { categorySlug: 'inventada' } } },
        { categorySlugs: [...CATEGORIES.keys()] },
      ),
    /Categoría inválida/,
  );
  assert.throws(
    () => validateOverrides({ items: { item000003: { unknown: true } } }),
    /no permitida/,
  );
  assert.throws(() => validateOverrides({ extra: true }), /Clave no permitida/);

  const prepared = prepareCatalog([item, keychain, other], overrides, {
    categoriesBySlug: CATEGORIES,
    now: '2026-12-28T10:00:00.000Z',
  });
  assert.equal(prepared.products.length, 2);
  assert.equal(prepared.excluded.length, 1);
  const importedOther = prepared.products.find((p) => p.wallapopId === other.wallapopId);
  assert.equal(importedOther.categorySlug, 'llaveros');
  assert.equal(importedOther.categoryId, CATEGORIES.get('llaveros').id);
  assert.equal(importedOther.isFeatured, true);
  assert.equal(importedOther.images[0].altText, 'Figura (foto 1)');
  assert.equal(importedOther.status, 'published');
  assert.equal(importedOther.images[0].baseKey.startsWith(`products/${importedOther.id}/`), true);
});

test('prepareCatalog produces deterministic UUIDs and unique slugs', () => {
  const first = deterministicUuid('wallapop:product:item000001');
  assert.equal(first, deterministicUuid('wallapop:product:item000001'));
  assert.match(first, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-8[0-9a-f]{3}-[0-9a-f]{12}$/);

  const a = normaliseWallapopItem(rawItem({ id: 'item000011', slug: 'misma-pieza-1' }));
  const b = normaliseWallapopItem(
    rawItem({ id: 'item000012', title: 'Otra', slug: 'misma-pieza-1' }),
  );
  const prepared = prepareCatalog([a, b], new Map(), {
    categoriesBySlug: CATEGORIES,
    now: '2026-12-28T10:00:00.000Z',
  });
  const slugs = prepared.products.map((p) => p.slug).sort();
  assert.deepEqual(slugs, ['misma-pieza-1', 'misma-pieza-1-2']);
  assert.equal(new Set(prepared.products.map((p) => p.id)).size, 2);
});

test('prepareCatalog rejects missing images and unknown categories', () => {
  const item = normaliseWallapopItem(rawItem({ images: [] }));
  assert.throws(
    () => prepareCatalog([item], new Map(), { categoriesBySlug: CATEGORIES }),
    /no tiene imágenes/,
  );
  const valid = normaliseWallapopItem(rawItem({ title: 'Figura decorativa' }));
  assert.throws(
    () =>
      prepareCatalog([valid], new Map(), {
        categoriesBySlug: new Map([['pendientes', CATEGORIES.get('pendientes')]]),
      }),
    /no existe/,
  );
});

test('sharp pipeline emits matching no-upscale WebP variants', async () => {
  const source = await sharp({
    create: { width: 1000, height: 500, channels: 3, background: { r: 200, g: 100, b: 50 } },
  })
    .png()
    .toBuffer();
  const processed = await processImageBuffer(source, { altText: 'Prueba' });
  assert.equal(processed.format, 'webp');
  assert.deepEqual(processed.variantWidths, [480, 960, 1000]);
  assert.equal(processed.width, 1000);
  assert.equal(processed.height, 500);
  assert.equal(processed.variants.length, 3);
  for (const variant of processed.variants) {
    const header = inspectImageHeader(variant.bytes);
    assert.equal(header?.format, 'webp');
    assert.equal(header?.width, variant.width);
    assert.equal(header?.height, Math.round((500 / 1000) * variant.width));
    const metadata = await sharp(variant.bytes).metadata();
    assert.equal(metadata.exif, undefined);
  }

  const small = await sharp({
    create: {
      width: 320,
      height: 160,
      channels: 4,
      background: { r: 10, g: 20, b: 30, alpha: 0.5 },
    },
  })
    .png()
    .toBuffer();
  const processedSmall = await processImageBuffer(small);
  assert.deepEqual(processedSmall.variantWidths, [320]);
  assert.equal(processedSmall.variants[0].width, 320);

  await assert.rejects(
    () => processImageBuffer(Buffer.from('not an image')),
    /Formato no compatible/,
  );
});
