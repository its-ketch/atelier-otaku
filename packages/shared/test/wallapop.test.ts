import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  isAllowedWallapopImageUrl,
  isAllowedWallapopItemUrl,
  parseWallapopItemPreview,
  wallapopImageUrlSchema,
  wallapopItemUrlSchema,
} from '../src/index.ts';

const ITEM_URL = 'https://es.wallapop.com/item/pendientes-luna-de-medianoche-1130481971';
const CDN_IMAGE =
  'https://cdn.wallapop.com/images/10420/ip/25/__/c10420p1130481971/i5634105179.jpg';

function itemPage(item: Record<string, unknown>): string {
  return `<html><body><script id="__NEXT_DATA__" type="application/json">${JSON.stringify({
    props: { pageProps: { item } },
  })}</script></body></html>`;
}

function rawItem(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: 'abc123456',
    slug: 'pendientes-luna-de-medianoche-1130481971',
    title: 'Pendientes Luna de Medianoche',
    description: 'Pendientes artesanales\r\nhechos a mano\u0007 en Madrid.',
    price: { amount: 12.5, currency: 'EUR' },
    images: [
      {
        id: 'img1',
        urls: {
          small: `${CDN_IMAGE}?pictureSize=W320`,
          medium: `${CDN_IMAGE}?pictureSize=W640`,
        },
      },
      { id: 'img1', urls: { medium: `${CDN_IMAGE}?pictureSize=W640` } },
      { id: 'img2', urls: { big: `${CDN_IMAGE}?pictureSize=W800&other=1` } },
    ],
    ...overrides,
  };
}

test('Wallapop item and CDN URL allowlists reject SSRF and malformed URLs', () => {
  assert.equal(isAllowedWallapopItemUrl(ITEM_URL), true);
  assert.equal(wallapopItemUrlSchema.safeParse(ITEM_URL).success, true);

  for (const bad of [
    'http://es.wallapop.com/item/abc',
    'https://evil.example/item/abc',
    'https://es.wallapop.com.evil.example/item/abc',
    'https://sub.es.wallapop.com/item/abc',
    'https://user:pass@es.wallapop.com/item/abc',
    'https://es.wallapop.com:8443/item/abc',
    'https://es.wallapop.com/user/atelierotaku',
    'https://es.wallapop.com/item/abc/extra',
    'https://es.wallapop.com/item/ABC',
    'https://es.wallapop.com/item/abc?x=1',
    'https://es.wallapop.com/item/abc#frag',
    'not a url',
    '',
  ]) {
    assert.equal(isAllowedWallapopItemUrl(bad), false, bad);
    assert.equal(wallapopItemUrlSchema.safeParse(bad).success, false, bad);
  }

  assert.equal(isAllowedWallapopImageUrl(CDN_IMAGE), true);
  assert.equal(wallapopImageUrlSchema.safeParse(CDN_IMAGE).success, true);
  for (const bad of [
    'http://cdn.wallapop.com/images/a.jpg',
    'https://cdn.wallapop.com.evil.example/images/a.jpg',
    'https://evil.example/images/a.jpg',
    'https://user:pass@cdn.wallapop.com/images/a.jpg',
    'https://cdn.wallapop.com:8443/images/a.jpg',
  ]) {
    assert.equal(isAllowedWallapopImageUrl(bad), false, bad);
    assert.equal(wallapopImageUrlSchema.safeParse(bad).success, false, bad);
  }
});

test('Wallapop item preview parses safe plain text, price and allowlisted images', () => {
  const preview = parseWallapopItemPreview(itemPage(rawItem()), ITEM_URL);
  assert.equal(preview.wallapopUrl, ITEM_URL);
  assert.equal(preview.title, 'Pendientes Luna de Medianoche');
  assert.equal(preview.description, 'Pendientes artesanales\nhechos a mano en Madrid.');
  assert.equal(preview.priceCents, 1250);
  assert.equal(preview.categoryHintSlug, 'pendientes');
  assert.equal(preview.images.length, 2);
  assert.equal(preview.images[0]?.url, `${CDN_IMAGE}?pictureSize=W640`);
  assert.equal(preview.images[1]?.url, `${CDN_IMAGE}?pictureSize=W800&other=1`);
  assert.equal('seller' in preview, false);
});

test('Wallapop item preview accepts the item-page cash price shape', () => {
  const preview = parseWallapopItemPreview(
    itemPage(rawItem({ price: { cash: { amount: 7, currency: 'EUR' }, financed: null } })),
    ITEM_URL,
  );
  assert.equal(preview.priceCents, 700);
  assert.throws(() =>
    parseWallapopItemPreview(
      itemPage(rawItem({ price: { cash: { amount: 7, currency: 'USD' } } })),
      ITEM_URL,
    ),
  );
});

test('Wallapop item preview fills slug from the URL and infers non-title categories', () => {
  const preview = parseWallapopItemPreview(
    itemPage(rawItem({ slug: undefined, title: 'Llavero estelar', description: 'Hecho a mano' })),
    ITEM_URL,
  );
  assert.equal(preview.title, 'Llavero estelar');
  assert.equal(preview.categoryHintSlug, 'llaveros');
  assert.equal(preview.wallapopUrl, ITEM_URL);

  const other = parseWallapopItemPreview(
    itemPage(rawItem({ title: 'Broche brillante', description: 'Una pieza única' })),
    'https://es.wallapop.com/item/broche-brillante-123456',
  );
  assert.equal(other.categoryHintSlug, 'otros');
});

test('Wallapop item preview fails generically on blocked or malformed pages', () => {
  const cases: unknown[] = [
    '',
    '<html><body>CAPTCHA</body></html>',
    '<html><script id="__NEXT_DATA__">{bad json}</script></html>',
    itemPage(rawItem({ id: 'x' })),
    itemPage(rawItem({ title: '   ' })),
    itemPage(rawItem({ title: 'x'.repeat(141) })),
    itemPage(rawItem({ description: 'x'.repeat(5001) })),
    itemPage(rawItem({ price: { amount: 10, currency: 'USD' } })),
    itemPage(rawItem({ price: { amount: -2, currency: 'EUR' } })),
    itemPage(rawItem({ images: [{ id: 'bad', urls: { medium: 'https://evil.example/a.jpg' } }] })),
  ];
  for (const html of cases) {
    assert.throws(() => parseWallapopItemPreview(html, ITEM_URL));
  }
  assert.throws(() =>
    parseWallapopItemPreview(itemPage(rawItem()), 'https://evil.example/item/abc'),
  );
});
