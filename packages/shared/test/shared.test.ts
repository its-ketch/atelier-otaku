import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  buildCommissionEmailPayload,
  COMMISSION_RATE_LIMIT_MAX,
  categoryCreateInputSchema,
  categoryOrderInputSchema,
  categoryUpdateInputSchema,
  computeSnapshotRevision,
  computeVariantWidths,
  contentImageAltSchema,
  createSnapshot,
  detectImageType,
  formatPriceCents,
  generateUniqueCategorySlug,
  generateUniqueProductSlug,
  hashRateLimitKey,
  imageVariantKey,
  inspectImageHeader,
  instagramDmUrlSchema,
  isHoneypotFilled,
  isRateLimited,
  isSubmissionTooFast,
  isTurnstileTestSecret,
  normaliseContact,
  parseAndVerifySnapshot,
  productCreateInputSchema,
  productImageMetaSchema,
  productImageOrderSchema,
  productPublishIssues,
  productUpdateInputSchema,
  rateLimitWindowStart,
  type SiteSnapshot,
  type SnapshotPayload,
  type SnapshotProduct,
  selectHomeFeatured,
  selectRelatedProducts,
  sendCommissionEmail,
  siteContentUpdateInputSchema,
  slugify,
  sortProductsForCatalog,
  variantHeightForWidth,
  verifySnapshotRevision,
  verifyTurnstileToken,
  wallapopUrlSchema,
} from '../src/index.ts';

const CATEGORY_ID = '11111111-1111-4111-8111-111111111111';
const PRODUCT_A = '22222222-2222-4222-8222-222222222222';
const PRODUCT_B = '33333333-3333-4333-8333-333333333333';
const PRODUCT_C = '44444444-4444-4444-8444-444444444444';
const PRODUCT_D = '55555555-5555-4555-8555-555555555555';
const IMAGE_A = '66666666-6666-4666-8666-666666666666';
const CONTENT_IMAGE = '77777777-7777-4777-8777-777777777777';
const BASE_TIME = '2026-12-01T10:00:00.000Z';

function makeProduct(id: string, overrides: Partial<SnapshotProduct> = {}): SnapshotProduct {
  const imageId = overrides.images?.[0]?.id ?? IMAGE_A;
  return {
    id,
    slug: `pieza-${id.slice(0, 4)}`,
    title: `Pieza ${id.slice(0, 4)}`,
    description: 'Descripción de prueba',
    priceCents: 1200,
    currency: 'EUR',
    categoryId: CATEGORY_ID,
    availability: 'available',
    isFeatured: false,
    wallapopUrl: 'https://es.wallapop.com/item/pieza',
    instagramUrl: null,
    materials: null,
    dimensions: null,
    care: null,
    publishedAt: BASE_TIME,
    soldAt: null,
    createdAt: BASE_TIME,
    updatedAt: BASE_TIME,
    images: [
      {
        id: imageId,
        baseKey: `products/${id}/${imageId}`,
        altText: 'Pieza de prueba',
        format: 'jpeg',
        variantWidths: [480, 640],
        width: 640,
        height: 640,
        position: 0,
        createdAt: BASE_TIME,
      },
    ],
    ...overrides,
  };
}

function makePayload(products: SnapshotProduct[]): SnapshotPayload {
  return {
    schemaVersion: 1,
    categories: [{ id: CATEGORY_ID, slug: 'pendientes', name: 'Pendientes', position: 0 }],
    products,
    content: {
      hero: { title: 'Atelier Otaku', subtitle: 'Hecho a mano', imageId: CONTENT_IMAGE },
      about: { title: 'Sobre mí', body: 'Texto', imageId: null },
      commission: { intro: 'Encargos', process: 'Proceso' },
      socialLinks: {
        instagram: 'https://www.instagram.com/otaku.atelier/',
        wallapop: 'https://es.wallapop.com/user/atelierotaku-460902760',
        tiktok: 'https://www.tiktok.com/@atelierotaku',
        x: 'https://x.com/AtelierOtaku',
        email: 'hola@atelierotaku.es',
        instagramDmUrl: 'https://ig.me/m/otaku.atelier',
      },
      announcement: 'Nueva colección disponible',
    },
    contentImages: [
      {
        id: CONTENT_IMAGE,
        baseKey: `content/${CONTENT_IMAGE}`,
        altText: 'Composición de prueba',
        format: 'jpeg',
        variantWidths: [480, 960],
        width: 960,
        height: 1200,
        createdAt: BASE_TIME,
      },
    ],
  };
}

test('slugify removes Spanish accents and optional slugs avoid reserved routes', () => {
  assert.equal(slugify('Pendientes Luna de Medianoche'), 'pendientes-luna-de-medianoche');
  assert.equal(slugify('Llavero Gatito Galáctico'), 'llavero-gatito-galactico');
  assert.equal(slugify('  ¿Otros?  '), 'otros');
  assert.equal(generateUniqueProductSlug('Pendientes Luna', []), 'pendientes-luna');
  assert.equal(generateUniqueProductSlug('categoria', []), 'categoria-2');
  assert.equal(
    generateUniqueProductSlug('Pendientes Luna', ['pendientes-luna', 'pendientes-luna-2']),
    'pendientes-luna-3',
  );
});

test('price is formatted in es-ES euros', () => {
  const formatted = formatPriceCents(1400);
  assert.match(formatted, /^14,00\s?€$/);
  assert.match(formatPriceCents(950), /^9,50\s?€$/);
});

test('URL allowlists enforce HTTPS and allowed hosts', () => {
  assert.equal(wallapopUrlSchema.safeParse('https://es.wallapop.com/item/abc').success, true);
  assert.equal(wallapopUrlSchema.safeParse('http://es.wallapop.com/item/abc').success, false);
  assert.equal(wallapopUrlSchema.safeParse('https://evil.example/item/abc').success, false);
  assert.equal(wallapopUrlSchema.safeParse('javascript:alert(1)').success, false);
  assert.equal(instagramDmUrlSchema.safeParse('https://ig.me/m/otaku.atelier').success, true);
  assert.equal(instagramDmUrlSchema.safeParse('https://instagram.com/otaku.atelier').success, true);
  assert.equal(instagramDmUrlSchema.safeParse('https://evil.example/otaku.atelier').success, false);
});

test('variant widths never upscale and deduplicate', () => {
  assert.deepEqual(computeVariantWidths(400), [400]);
  assert.deepEqual(computeVariantWidths(480), [480]);
  assert.deepEqual(computeVariantWidths(640), [480, 640]);
  assert.deepEqual(computeVariantWidths(960), [480, 960]);
  assert.deepEqual(computeVariantWidths(1200), [480, 960, 1200]);
  assert.deepEqual(computeVariantWidths(1600), [480, 960, 1600]);
  assert.deepEqual(computeVariantWidths(2400), [480, 960, 1600]);
  assert.equal(imageVariantKey('products/p/i', 480, 'jpeg'), 'products/p/i/480.jpg');
  assert.equal(imageVariantKey('products/p/i', 480, 'webp'), 'products/p/i/480.webp');
});

test('magic-byte detection accepts only JPEG, PNG and WebP', () => {
  assert.equal(detectImageType(new Uint8Array([0xff, 0xd8, 0xff, 0xe0])), 'jpeg');
  assert.equal(
    detectImageType(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
    'png',
  );
  assert.equal(
    detectImageType(new Uint8Array([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50])),
    'webp',
  );
  assert.equal(detectImageType(new TextEncoder().encode('<svg></svg>')), null);
  assert.equal(detectImageType(new TextEncoder().encode('<html></html>')), null);
});

function bytes(...parts: number[][]): Uint8Array {
  return Uint8Array.from(parts.flat());
}

function ascii(text: string): number[] {
  return [...text].map((char) => char.charCodeAt(0));
}

function u16be(value: number): number[] {
  return [(value >>> 8) & 0xff, value & 0xff];
}

function u16le(value: number): number[] {
  return [value & 0xff, (value >>> 8) & 0xff];
}

function u24le(value: number): number[] {
  return [value & 0xff, (value >>> 8) & 0xff, (value >>> 16) & 0xff];
}

function u32be(value: number): number[] {
  return [(value >>> 24) & 0xff, (value >>> 16) & 0xff, (value >>> 8) & 0xff, value & 0xff];
}

function u32le(value: number): number[] {
  return [...u24le(value), (value >>> 24) & 0xff];
}

function jpegHeader(width: number, height: number): Uint8Array {
  return bytes([0xff, 0xd8, 0xff, 0xc0], u16be(8), [0x08], u16be(height), u16be(width), [0x01]);
}

function pngHeader(width: number, height: number): Uint8Array {
  return bytes(
    [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
    u32be(13),
    ascii('IHDR'),
    u32be(width),
    u32be(height),
    [8, 6, 0, 0, 0],
    [0, 0, 0, 0],
  );
}

function webpLossyHeader(width: number, height: number): Uint8Array {
  return bytes(
    ascii('RIFF'),
    u32le(22),
    ascii('WEBP'),
    ascii('VP8 '),
    u32le(10),
    [0, 0, 0],
    [0x9d, 0x01, 0x2a],
    u16le(width),
    u16le(height),
  );
}

function webpLosslessHeader(width: number, height: number): Uint8Array {
  const bits = ((width - 1) | ((height - 1) << 14)) >>> 0;
  return bytes(
    ascii('RIFF'),
    u32le(17),
    ascii('WEBP'),
    ascii('VP8L'),
    u32le(5),
    [0x2f],
    u32le(bits),
  );
}

function webpExtendedHeader(width: number, height: number): Uint8Array {
  return bytes(
    ascii('RIFF'),
    u32le(22),
    ascii('WEBP'),
    ascii('VP8X'),
    u32le(10),
    [0, 0, 0, 0],
    u24le(width - 1),
    u24le(height - 1),
  );
}

test('image header inspection parses real dimensions and rejects malformed data', () => {
  assert.deepEqual(inspectImageHeader(jpegHeader(640, 480)), {
    format: 'jpeg',
    width: 640,
    height: 480,
  });
  assert.deepEqual(inspectImageHeader(pngHeader(800, 600)), {
    format: 'png',
    width: 800,
    height: 600,
  });
  assert.deepEqual(inspectImageHeader(webpLossyHeader(1200, 900)), {
    format: 'webp',
    width: 1200,
    height: 900,
  });
  assert.deepEqual(inspectImageHeader(webpLosslessHeader(480, 360)), {
    format: 'webp',
    width: 480,
    height: 360,
  });
  assert.deepEqual(inspectImageHeader(webpExtendedHeader(1600, 1200)), {
    format: 'webp',
    width: 1600,
    height: 1200,
  });
  assert.equal(inspectImageHeader(jpegHeader(640, 480).slice(0, 8)), null);
  assert.equal(inspectImageHeader(pngHeader(800, 600).slice(0, 20)), null);
  assert.equal(inspectImageHeader(webpLossyHeader(640, 480).slice(0, 25)), null);
  assert.equal(inspectImageHeader(new TextEncoder().encode('<svg></svg>')), null);
  assert.equal(variantHeightForWidth(2000, 1500, 480), 360);
  assert.equal(variantHeightForWidth(481, 800, 480), 798);
  assert.equal(variantHeightForWidth(9000, 20, 100), 1);
  assert.throws(() => variantHeightForWidth(0, 100, 50), RangeError);
});

test('category inputs validate names, unique slugs and ordering', () => {
  assert.equal(categoryCreateInputSchema.safeParse({ name: '  Broches  ' }).success, true);
  assert.equal(categoryCreateInputSchema.safeParse({ name: '' }).success, false);
  assert.equal(categoryCreateInputSchema.safeParse({ name: 'x'.repeat(61) }).success, false);
  assert.equal(categoryUpdateInputSchema.safeParse({ name: 'Llaveros' }).success, true);
  assert.equal(
    generateUniqueCategorySlug('Pendientes de luna', ['pendientes-de-luna']),
    'pendientes-de-luna-2',
  );
  assert.equal(generateUniqueCategorySlug('!!!', []), 'categoria-2');
  assert.equal(
    categoryOrderInputSchema.safeParse({ categoryIds: [CATEGORY_ID, CATEGORY_ID] }).success,
    false,
  );
  assert.equal(categoryOrderInputSchema.safeParse({ categoryIds: [CATEGORY_ID] }).success, true);
});

test('content image alt text and content update input are validated', () => {
  assert.equal(contentImageAltSchema.safeParse({ altText: 'Pendientes de luna' }).success, true);
  assert.equal(contentImageAltSchema.safeParse({ altText: '   ' }).success, false);
  const payload = makePayload([]);
  const update = { content: payload.content };
  assert.equal(siteContentUpdateInputSchema.safeParse(update).success, true);
  assert.equal(
    siteContentUpdateInputSchema.safeParse({
      content: { ...payload.content, hero: { ...payload.content.hero, title: '' } },
    }).success,
    false,
  );
  assert.equal(
    siteContentUpdateInputSchema.safeParse({
      ...update,
      commissions: [],
    }).success,
    false,
  );
});

test('hero and about optional copy fields are validated and trimmed', async () => {
  const payload = makePayload([]);
  const base = payload.content;

  const legacy = siteContentUpdateInputSchema.safeParse({ content: base });
  assert.equal(legacy.success, true);
  if (legacy.success) {
    assert.equal(legacy.data.content.hero.kicker, undefined);
    assert.equal(legacy.data.content.about.lead, undefined);
  }

  const extended = {
    content: {
      ...base,
      hero: { ...base.hero, kicker: '  Hecho a mano  ', caption: '  Piezas únicas  ' },
      about: {
        ...base.about,
        eyebrow: '  El taller  ',
        lead: '  Entradilla  ',
        processEyebrow: '  Cómo trabajo  ',
        processTitle: '  Paso a paso  ',
        processCards: [
          { title: ' Uno ', body: ' Texto uno ' },
          { title: 'Dos', body: 'Texto dos' },
          { title: 'Tres', body: 'Texto tres' },
        ],
      },
    },
  };
  const parsed = siteContentUpdateInputSchema.safeParse(extended);
  assert.equal(parsed.success, true);
  if (parsed.success) {
    assert.equal(parsed.data.content.hero.kicker, 'Hecho a mano');
    assert.equal(parsed.data.content.hero.caption, 'Piezas únicas');
    assert.equal(parsed.data.content.about.lead, 'Entradilla');
    assert.equal(parsed.data.content.about.processCards?.[0]?.title, 'Uno');
    assert.equal(parsed.data.content.about.processCards?.[0]?.body, 'Texto uno');
  }

  const cleared = {
    content: {
      ...extended.content,
      hero: { ...extended.content.hero, kicker: '', caption: '' },
      about: {
        ...extended.content.about,
        eyebrow: '',
        lead: '',
        processEyebrow: '',
        processTitle: '',
      },
    },
  };
  assert.equal(siteContentUpdateInputSchema.safeParse(cleared).success, true);

  const tooLong = {
    content: {
      ...extended.content,
      hero: { ...extended.content.hero, kicker: 'x'.repeat(81) },
    },
  };
  assert.equal(siteContentUpdateInputSchema.safeParse(tooLong).success, false);

  const tooManyCards = {
    content: {
      ...extended.content,
      about: {
        ...extended.content.about,
        processCards: [
          { title: 'Uno', body: 'Texto' },
          { title: 'Dos', body: 'Texto' },
        ],
      },
    },
  };
  assert.equal(siteContentUpdateInputSchema.safeParse(tooManyCards).success, false);

  const emptyCardTitle = {
    content: {
      ...extended.content,
      about: {
        ...extended.content.about,
        processCards: [
          { title: '  ', body: 'Texto' },
          { title: 'Dos', body: 'Texto' },
          { title: 'Tres', body: 'Texto' },
        ],
      },
    },
  };
  assert.equal(siteContentUpdateInputSchema.safeParse(emptyCardTitle).success, false);

  const legacySnapshot = await createSnapshot(payload, BASE_TIME);
  assert.equal(await verifySnapshotRevision(legacySnapshot), true);
  const legacyRaw = JSON.parse(JSON.stringify(legacySnapshot)) as Record<string, unknown>;
  delete ((legacyRaw.content as Record<string, unknown>).hero as Record<string, unknown>).kicker;
  assert.equal(await verifySnapshotRevision(legacyRaw as unknown as SiteSnapshot), true);
  const extendedSnapshot = await createSnapshot(
    { ...payload, content: extended.content },
    BASE_TIME,
  );
  assert.equal(await verifySnapshotRevision(extendedSnapshot), true);
});

test('commission anti-abuse helpers, Turnstile and Resend payloads are safe', async () => {
  assert.equal(rateLimitWindowStart(1_000_000, 600_000), 600_000);
  assert.equal(isRateLimited(COMMISSION_RATE_LIMIT_MAX), false);
  assert.equal(isRateLimited(COMMISSION_RATE_LIMIT_MAX + 1), true);
  assert.equal(isTurnstileTestSecret('1x0000000000000000000000000000000AA'), true);
  assert.equal(isTurnstileTestSecret('real-secret'), false);

  assert.deepEqual(
    await verifyTurnstileToken({
      secret: '1x0000000000000000000000000000000AA',
      token: '',
      environment: 'development',
    }),
    { ok: true, errorCodes: [] },
  );
  assert.equal(
    (
      await verifyTurnstileToken({
        secret: '1x0000000000000000000000000000000AA',
        token: 'token',
        environment: 'production',
      })
    ).ok,
    false,
  );
  assert.equal(
    (await verifyTurnstileToken({ secret: '', token: 'token', environment: 'production' })).ok,
    false,
  );
  const verifyFetch = (async () =>
    new Response(JSON.stringify({ success: true }), {
      headers: { 'Content-Type': 'application/json' },
    })) as typeof fetch;
  assert.equal(
    (
      await verifyTurnstileToken({
        secret: 'secret',
        token: 'token',
        environment: 'production',
        fetchImpl: verifyFetch,
      })
    ).ok,
    true,
  );
  const failedVerifyFetch = (async () =>
    new Response(JSON.stringify({ success: false, 'error-codes': ['invalid-input-response'] }), {
      headers: { 'Content-Type': 'application/json' },
    })) as typeof fetch;
  const failedVerify = await verifyTurnstileToken({
    secret: 'secret',
    token: 'bad',
    environment: 'production',
    fetchImpl: failedVerifyFetch,
  });
  assert.equal(failedVerify.ok, false);
  assert.deepEqual(failedVerify.errorCodes, ['invalid-input-response']);

  const emailPayload = buildCommissionEmailPayload(
    {
      id: '12345678-1234-4123-8123-123456789012',
      name: 'Ana',
      contact: 'ana@example.com',
      contactType: 'email',
      message: 'Una idea preciosa',
      budget: '25 €',
      createdAt: '2026-12-26T10:00:00.000Z',
    },
    { from: 'hola@example.test', to: 'admin@example.test' },
  );
  assert.equal(emailPayload.reply_to, 'ana@example.com');
  assert.match(emailPayload.text, /admin\.atelierotaku\.es\/solicitudes\/12345678/);
  const instagramPayload = buildCommissionEmailPayload(
    {
      id: '12345678-1234-4123-8123-123456789012',
      name: 'Ana',
      contact: 'otaku_test',
      contactType: 'instagram',
      message: 'Una idea preciosa',
      budget: null,
      createdAt: '2026-12-26T10:00:00.000Z',
    },
    { from: 'hola@example.test', to: 'admin@example.test' },
  );
  assert.equal('reply_to' in instagramPayload, false);

  let capturedInit: RequestInit | undefined;
  const sendFetch = (async (_url: string | URL | Request, init?: RequestInit) => {
    capturedInit = init;
    return new Response(JSON.stringify({ id: 'email-id' }), { status: 200 });
  }) as typeof fetch;
  assert.deepEqual(await sendCommissionEmail(emailPayload, 're_test', sendFetch), { ok: true });
  assert.equal(new Headers(capturedInit?.headers).get('Authorization'), 'Bearer re_test');
  assert.equal((await sendCommissionEmail(emailPayload, undefined, sendFetch)).ok, false);
});

test('contact normalisation separates email and Instagram handles', () => {
  assert.deepEqual(normaliseContact('  Persona@Example.COM '), {
    contact: 'persona@example.com',
    contactType: 'email',
  });
  assert.deepEqual(normaliseContact('@otaku.atelier'), {
    contact: 'otaku.atelier',
    contactType: 'instagram',
  });
  assert.equal(normaliseContact('not-an-email'), null);
  assert.equal(normaliseContact('@'), null);
});

test('honeypot, timing and privacy-preserving rate-limit hash helpers', async () => {
  assert.equal(isHoneypotFilled(''), false);
  assert.equal(isHoneypotFilled('   '), false);
  assert.equal(isHoneypotFilled('spam'), true);
  assert.equal(isSubmissionTooFast(1000, 2000, 2500), true);
  assert.equal(isSubmissionTooFast(1000, 4000, 2500), false);
  assert.equal(isSubmissionTooFast(Number.NaN, 4000, 2500), true);
  const first = await hashRateLimitKey('203.0.113.10', 'local-salt');
  const second = await hashRateLimitKey('203.0.113.10', 'local-salt');
  const other = await hashRateLimitKey('203.0.113.10', 'other-salt');
  assert.equal(first, second);
  assert.notEqual(first, other);
  assert.equal(first.includes('203.0.113.10'), false);
  assert.match(first, /^[a-f0-9]{64}$/);
});

test('catalog sorting groups availability and highlights featured available pieces', () => {
  const products: SnapshotProduct[] = [
    makeProduct(PRODUCT_A, {
      availability: 'sold',
      isFeatured: true,
      publishedAt: '2026-12-05T10:00:00.000Z',
    }),
    makeProduct(PRODUCT_B, {
      availability: 'reserved',
      isFeatured: true,
      publishedAt: '2026-12-04T10:00:00.000Z',
    }),
    makeProduct(PRODUCT_C, {
      availability: 'available',
      isFeatured: false,
      publishedAt: '2026-12-03T10:00:00.000Z',
    }),
    makeProduct(PRODUCT_D, {
      availability: 'available',
      isFeatured: true,
      publishedAt: '2026-12-02T10:00:00.000Z',
    }),
  ];
  const sorted = sortProductsForCatalog(products);
  assert.deepEqual(
    sorted.map((product) => product.id),
    [PRODUCT_D, PRODUCT_C, PRODUCT_B, PRODUCT_A],
  );
});

test('home featured excludes sold pieces and fills with newest available', () => {
  const products: SnapshotProduct[] = [
    makeProduct(PRODUCT_A, { availability: 'sold', isFeatured: true }),
    makeProduct(PRODUCT_B, { availability: 'reserved', isFeatured: true }),
    makeProduct(PRODUCT_C, {
      availability: 'available',
      isFeatured: true,
      publishedAt: '2026-12-03T10:00:00.000Z',
    }),
    makeProduct(PRODUCT_D, {
      availability: 'available',
      isFeatured: false,
      publishedAt: '2026-12-05T10:00:00.000Z',
    }),
  ];
  const featured = selectHomeFeatured(products);
  assert.equal(
    featured.some((product) => product.id === PRODUCT_A),
    false,
  );
  assert.deepEqual(
    featured.map((product) => product.id),
    [PRODUCT_C, PRODUCT_D, PRODUCT_B],
  );
});

test('related products only include available pieces from the same category', () => {
  const products: SnapshotProduct[] = [
    makeProduct(PRODUCT_A, { availability: 'available' }),
    makeProduct(PRODUCT_B, { availability: 'reserved' }),
    makeProduct(PRODUCT_C, { availability: 'sold' }),
    makeProduct(PRODUCT_D, {
      availability: 'available',
      categoryId: '99999999-9999-4999-8999-999999999999',
    }),
  ];
  const related = selectRelatedProducts(products, { id: PRODUCT_A, categoryId: CATEGORY_ID });
  assert.deepEqual(
    related.map((product) => product.id),
    [],
  );
});

test('product input schemas validate fields, empty optionals and image limits', () => {
  const parsed = productCreateInputSchema.safeParse({
    title: '  Pendientes de prueba  ',
    slug: '',
    description: 'Descripción',
    priceCents: 1500,
    categoryId: CATEGORY_ID,
    availability: 'available',
    isFeatured: true,
    wallapopUrl: 'https://es.wallapop.com/item/prueba',
    instagramUrl: '',
    materials: '  Resina  ',
    dimensions: '',
    care: null,
  });
  assert.equal(parsed.success, true);
  if (parsed.success) {
    assert.equal(parsed.data.title, 'Pendientes de prueba');
    assert.equal(parsed.data.slug, null);
    assert.equal(parsed.data.instagramUrl, null);
    assert.equal(parsed.data.materials, 'Resina');
    assert.equal(parsed.data.dimensions, null);
  }

  const badUrl = productCreateInputSchema.safeParse({
    title: 'Pieza',
    description: '',
    priceCents: 100,
    categoryId: CATEGORY_ID,
    availability: 'available',
    isFeatured: false,
    wallapopUrl: 'https://evil.example/item',
    instagramUrl: null,
    materials: null,
    dimensions: null,
    care: null,
  });
  assert.equal(badUrl.success, false);

  const negativePrice = productUpdateInputSchema.safeParse({ priceCents: -1 });
  assert.equal(negativePrice.success, false);
  assert.equal(productUpdateInputSchema.safeParse({ availability: 'sold' }).success, true);

  assert.equal(
    productImageMetaSchema.safeParse({
      altText: 'Pieza',
      format: 'webp',
      variantWidths: [480, 960, 1600],
      width: 2000,
      height: 1500,
    }).success,
    true,
  );
  assert.equal(
    productImageMetaSchema.safeParse({
      altText: '',
      format: 'webp',
      variantWidths: [480, 960, 1800],
      width: 2000,
      height: 1500,
    }).success,
    false,
  );
  assert.equal(
    productImageMetaSchema.safeParse({
      altText: '',
      format: 'webp',
      variantWidths: [480, 960, 1600],
      width: 9000,
      height: 1500,
    }).success,
    false,
  );
  assert.equal(
    productImageMetaSchema.safeParse({
      altText: 'Pieza pequeña',
      format: 'webp',
      variantWidths: [480, 640],
      width: 640,
      height: 480,
    }).success,
    true,
  );
  assert.equal(
    productImageMetaSchema.safeParse({
      altText: '',
      format: 'webp',
      variantWidths: [1600],
      width: 100,
      height: 100,
    }).success,
    false,
  );
  assert.equal(
    productImageMetaSchema.safeParse({
      altText: '',
      format: 'webp',
      variantWidths: [480, 960],
      width: 640,
      height: 480,
    }).success,
    false,
  );
  assert.equal(productImageOrderSchema.safeParse({ imageIds: [IMAGE_A, IMAGE_A] }).success, false);
  assert.equal(productImageOrderSchema.safeParse({ imageIds: [] }).success, true);
});

test('publish readiness checks title, price, category, images and URLs', () => {
  const valid = {
    title: 'Pieza',
    priceCents: 1000,
    categoryId: CATEGORY_ID,
    wallapopUrl: 'https://es.wallapop.com/item/pieza',
    instagramUrl: null,
  };
  assert.deepEqual(productPublishIssues(valid, { categoryExists: true, imageCount: 1 }), []);
  const issues = productPublishIssues(
    {
      ...valid,
      priceCents: 0,
      wallapopUrl: 'https://evil.example/p',
      instagramUrl: 'https://evil.example/i',
    },
    { categoryExists: false, imageCount: 0 },
  );
  assert.deepEqual(
    issues.map((issue) => issue.path),
    ['priceCents', 'categoryId', 'images', 'wallapopUrl', 'instagramUrl'],
  );
});

test('snapshot builder is deterministic, revisioned and verifies content image references', async () => {
  const payload = makePayload([makeProduct(PRODUCT_A)]);
  const snapshot = await createSnapshot(payload, BASE_TIME);
  assert.equal(snapshot.revision.length, 64);
  assert.equal(await verifySnapshotRevision(snapshot), true);

  const reordered = makePayload([makeProduct(PRODUCT_A)]);
  reordered.content = { ...reordered.content };
  const second = await createSnapshot(reordered, '2026-12-02T10:00:00.000Z');
  assert.equal(second.revision, snapshot.revision);
  assert.equal(await computeSnapshotRevision(payload), snapshot.revision);

  const firstProduct = snapshot.products[0];
  assert.ok(firstProduct);
  const tampered: SiteSnapshot = {
    ...snapshot,
    products: [{ ...firstProduct, title: 'Cambiada' }],
  };
  assert.equal(await verifySnapshotRevision(tampered), false);
  await assert.rejects(parseAndVerifySnapshot(tampered));

  const invalid = makePayload([makeProduct(PRODUCT_A)]);
  invalid.content = {
    ...invalid.content,
    hero: { ...invalid.content.hero, imageId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' },
  };
  await assert.rejects(createSnapshot(invalid, BASE_TIME));
});
