import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  fetchWallapopImage,
  previewWallapopListing,
  WallapopAssistError,
} from '../src/worker/wallapop-assist.ts';

const ITEM_URL = 'https://es.wallapop.com/item/pendientes-luna-de-medianoche-1130481971';
const CDN_IMAGE =
  'https://cdn.wallapop.com/images/10420/ip/25/__/c10420p1130481971/i5634105179.jpg';

function itemPage(): string {
  const data = {
    props: {
      pageProps: {
        item: {
          id: 'abc123456',
          slug: 'pendientes-luna-de-medianoche-1130481971',
          title: 'Pendientes Luna de Medianoche',
          description: 'Hechos a mano en Madrid.',
          price: { amount: 12.5, currency: 'EUR' },
          images: [{ id: 'img1', urls: { medium: `${CDN_IMAGE}?pictureSize=W640` } }],
        },
        seller: { name: 'Private seller', email: 'seller@example.com' },
      },
    },
  };
  return `<html><body><script id="__NEXT_DATA__" type="application/json">${JSON.stringify(data)}</script></body></html>`;
}

function htmlResponse(body: string, init: ResponseInit = {}): Response {
  const headers = new Headers(init.headers);
  if (!headers.has('content-type')) headers.set('content-type', 'text/html; charset=utf-8');
  return new Response(body, { ...init, headers });
}

test('preview fetches only the exact listing URL with bounded redirect-free fetch', async () => {
  const calls: { url: string; init: RequestInit | undefined }[] = [];
  const preview = await previewWallapopListing(ITEM_URL, {
    fetchFn: async (input, init) => {
      calls.push({ url: String(input), init });
      return htmlResponse(itemPage());
    },
  });
  assert.equal(calls.length, 1);
  assert.equal(calls[0]?.url, ITEM_URL);
  assert.equal(calls[0]?.init?.redirect, 'manual');
  assert.equal(calls[0]?.init?.cache, 'no-store');
  assert.ok(calls[0]?.init?.signal instanceof AbortSignal);
  const headers = new Headers(calls[0]?.init?.headers);
  assert.equal(headers.get('user-agent')?.startsWith('AtelierOtakuAdminLinkAssist/'), true);
  assert.equal(preview.title, 'Pendientes Luna de Medianoche');
  assert.equal(preview.priceCents, 1250);
  assert.equal(preview.categoryHintSlug, 'pendientes');
  assert.equal(preview.images.length, 1);
  assert.equal(JSON.stringify(preview).includes('seller@example.com'), false);
});

test('preview rejects disallowed URLs before any fetch', async () => {
  let called = false;
  const fetchFn: typeof fetch = async () => {
    called = true;
    return htmlResponse(itemPage());
  };
  for (const bad of [
    'https://evil.example/item/abc',
    'https://es.wallapop.com/user/foo',
    'https://es.wallapop.com/item/abc?next=https://evil.example',
    'http://es.wallapop.com/item/abc',
  ]) {
    await assert.rejects(previewWallapopListing(bad, { fetchFn }), WallapopAssistError);
  }
  assert.equal(called, false);
});

test('preview rejects redirects, errors, non-html, blocked pages and oversized bodies', async () => {
  const cases: Array<{ makeResponse: () => Response; maxBytes?: number }> = [
    {
      makeResponse: () =>
        htmlResponse('', { status: 302, headers: { location: 'https://evil.example/' } }),
    },
    { makeResponse: () => htmlResponse('', { status: 403 }) },
    {
      makeResponse: () =>
        new Response(itemPage(), { headers: { 'content-type': 'application/json' } }),
    },
    { makeResponse: () => htmlResponse('<html><body>CAPTCHA</body></html>') },
    { makeResponse: () => htmlResponse(itemPage(), { status: 200 }), maxBytes: 50 },
  ];
  for (const { makeResponse, maxBytes } of cases) {
    await assert.rejects(
      previewWallapopListing(ITEM_URL, { fetchFn: async () => makeResponse(), maxBytes }),
      WallapopAssistError,
    );
  }
});

test('preview times out bounded fetches', async () => {
  const fetchFn: typeof fetch = (_input, init) =>
    new Promise((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () => reject(new Error('aborted')));
    });
  await assert.rejects(
    previewWallapopListing(ITEM_URL, { fetchFn, timeoutMs: 10 }),
    WallapopAssistError,
  );
});

test('image proxy accepts only allowlisted CDN images with valid raster bytes', async () => {
  const jpeg = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
  let requestedUrl = '';
  const result = await fetchWallapopImage(CDN_IMAGE, {
    fetchFn: async (input) => {
      requestedUrl = String(input);
      return new Response(jpeg, { headers: { 'content-type': 'image/jpeg' } });
    },
  });
  assert.equal(requestedUrl, CDN_IMAGE);
  assert.equal(result.format, 'jpeg');
  assert.equal(result.contentType, 'image/jpeg');
  assert.deepEqual([...result.bytes], [...jpeg]);

  let called = false;
  const fetchFn: typeof fetch = async () => {
    called = true;
    return new Response(jpeg, { headers: { 'content-type': 'image/jpeg' } });
  };
  for (const bad of [
    'https://evil.example/images/a.jpg',
    'https://es.wallapop.com/images/a.jpg',
    'http://cdn.wallapop.com/images/a.jpg',
    'https://cdn.wallapop.com:8443/images/a.jpg',
    'https://user:pass@cdn.wallapop.com/images/a.jpg',
  ]) {
    await assert.rejects(fetchWallapopImage(bad, { fetchFn }), WallapopAssistError);
  }
  assert.equal(called, false);
});

test('image proxy rejects redirects, non-images and oversized images', async () => {
  const jpeg = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
  const cases: Array<{ makeResponse: () => Response; maxBytes?: number }> = [
    {
      makeResponse: () =>
        new Response(null, { status: 301, headers: { location: 'https://evil.example/' } }),
    },
    { makeResponse: () => new Response(jpeg, { status: 404 }) },
    {
      makeResponse: () =>
        new Response('<html>not an image</html>', {
          headers: { 'content-type': 'text/html' },
        }),
    },
    {
      makeResponse: () => new Response(jpeg, { headers: { 'content-type': 'image/jpeg' } }),
      maxBytes: 3,
    },
  ];
  for (const { makeResponse, maxBytes } of cases) {
    await assert.rejects(
      fetchWallapopImage(CDN_IMAGE, { fetchFn: async () => makeResponse(), maxBytes }),
      WallapopAssistError,
    );
  }
});
