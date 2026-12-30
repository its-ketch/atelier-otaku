import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { PublicEnv } from '../src/worker/env.ts';
import app from '../src/worker/index.ts';

interface StoredObject {
  bytes: Uint8Array;
  options: unknown;
}

function jpegHeader(width: number, height: number): Uint8Array {
  const length = 8;
  return Uint8Array.from([
    0xff,
    0xd8,
    0xff,
    0xc0,
    (length >>> 8) & 0xff,
    length & 0xff,
    0x08,
    (height >>> 8) & 0xff,
    height & 0xff,
    (width >>> 8) & 0xff,
    width & 0xff,
    0x01,
  ]);
}

function createHarness(overrides: Partial<Record<keyof PublicEnv, string>> = {}) {
  const commissions: unknown[][] = [];
  const rateCounts = new Map<string, number>();
  const objects = new Map<string, StoredObject>();
  const DB = {
    prepare(sql: string) {
      let args: unknown[] = [];
      const statement = {
        bind(...values: unknown[]) {
          args = values;
          return statement;
        },
        async run() {
          if (sql.includes('INSERT INTO commission_rate_limits')) {
            const key = `${String(args[0])}|${String(args[1])}`;
            rateCounts.set(key, (rateCounts.get(key) ?? 0) + 1);
          }
          if (sql.includes('INSERT INTO commission_requests')) {
            commissions.push(args);
          }
          return { success: true };
        },
        async first() {
          if (sql.includes('SELECT count FROM commission_rate_limits')) {
            const key = `${String(args[0])}|${String(args[1])}`;
            return { count: rateCounts.get(key) ?? 0 };
          }
          return null;
        },
      };
      return statement;
    },
  };
  const MEDIA_PRIVATE = {
    async put(key: string, value: Uint8Array | string, options?: unknown) {
      const bytes =
        typeof value === 'string' ? new TextEncoder().encode(value) : new Uint8Array(value);
      objects.set(key, { bytes, options });
      return {};
    },
    async delete(key: string) {
      objects.delete(key);
      return {};
    },
  };
  const env = {
    DB,
    MEDIA_PRIVATE,
    ENVIRONMENT: 'development',
    TURNSTILE_SECRET_KEY: '1x0000000000000000000000000000000AA',
    RATE_LIMIT_SALT: 'test-rate-limit-salt',
    RESEND_FROM_EMAIL: 'hola@example.test',
    COMMISSION_NOTIFICATION_EMAIL: 'admin@example.test',
    ...overrides,
  } as unknown as PublicEnv;
  return { env, commissions, rateCounts, objects };
}

async function submit(
  env: PublicEnv,
  overrides: Record<string, string | File | undefined> = {},
): Promise<Response> {
  const values: Record<string, string | File | undefined> = {
    name: 'Ana Prueba',
    contact: 'Ana@Example.COM',
    message: 'Quiero unos pendientes personalizados inspirados en la luna.',
    budget: '25 €',
    consent: 'true',
    website: '',
    startedAt: String(Date.now() - 3000),
    turnstileToken: 'test-token',
    ...overrides,
  };
  const form = new FormData();
  for (const [key, value] of Object.entries(values)) {
    if (value === undefined) continue;
    form.append(key, value);
  }
  return app.fetch(
    new Request('http://localhost/api/commissions', { method: 'POST', body: form }),
    env,
  );
}

function outboxPayload(objects: Map<string, StoredObject>, id: string) {
  const object = objects.get(`dev-outbox/${id}.json`);
  assert.ok(object);
  return JSON.parse(new TextDecoder().decode(object.bytes)) as {
    from: string;
    to: string[];
    subject: string;
    text: string;
    reply_to?: string;
  };
}

test('valid commission submission stores data, private reference image and local outbox', async () => {
  const { env, commissions, objects } = createHarness();
  const reference = new File([jpegHeader(640, 480)], 'referencia.jpg', { type: 'image/jpeg' });
  const response = await submit(env, { reference });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { ok: true });
  assert.equal(commissions.length, 1);
  const row = commissions[0] ?? [];
  const id = String(row[0]);
  assert.equal(row[1], 'Ana Prueba');
  assert.equal(row[2], 'ana@example.com');
  assert.equal(row[3], 'email');
  assert.equal(row[4], 'Quiero unos pendientes personalizados inspirados en la luna.');
  assert.equal(row[5], '25 €');
  const referenceKey = String(row[6]);
  assert.match(referenceKey, new RegExp(`^commissions/${id}/[0-9a-f-]+\\.jpg$`));
  const storedImage = objects.get(referenceKey);
  assert.ok(storedImage);
  assert.deepEqual(storedImage.bytes, jpegHeader(640, 480));
  const outbox = outboxPayload(objects, id);
  assert.equal(outbox.from, 'hola@example.test');
  assert.deepEqual(outbox.to, ['admin@example.test']);
  assert.equal(outbox.reply_to, 'ana@example.com');
  assert.match(outbox.text, new RegExp(`admin\\.atelierotaku\\.es/solicitudes/${id}`));
  assert.equal(outbox.text.includes(referenceKey), false);
});

test('Instagram contacts are normalised without reply_to', async () => {
  const { env, commissions, objects } = createHarness();
  const response = await submit(env, { contact: '@Otaku_Test', reference: undefined });
  assert.equal(response.status, 200);
  const row = commissions[0] ?? [];
  assert.equal(row[2], 'Otaku_Test');
  assert.equal(row[3], 'instagram');
  const outbox = outboxPayload(objects, String(row[0]));
  assert.equal('reply_to' in outbox, false);
});

test('honeypot silently succeeds without writes; timing and validation failures do not store', async () => {
  const honeypot = createHarness();
  const honeypotResponse = await submit(honeypot.env, { website: 'spam-link' });
  assert.equal(honeypotResponse.status, 200);
  assert.deepEqual(await honeypotResponse.json(), { ok: true });
  assert.equal(honeypot.commissions.length, 0);
  assert.equal(honeypot.objects.size, 0);
  assert.equal(honeypot.rateCounts.size, 0);

  const tooFast = createHarness();
  const tooFastResponse = await submit(tooFast.env, { startedAt: String(Date.now()) });
  assert.equal(tooFastResponse.status, 400);
  assert.equal(tooFast.commissions.length, 0);
  assert.equal(tooFast.objects.size, 0);

  const missingTiming = createHarness();
  const missingTimingResponse = await submit(missingTiming.env, { startedAt: '' });
  assert.equal(missingTimingResponse.status, 400);
  assert.equal(missingTiming.commissions.length, 0);

  const invalid = createHarness();
  const invalidResponse = await submit(invalid.env, { consent: 'false', message: 'corta' });
  assert.equal(invalidResponse.status, 422);
  assert.equal(invalid.commissions.length, 0);
  assert.equal(invalid.objects.size, 0);
});

test('reference images must be valid raster images', async () => {
  const { env, commissions, objects } = createHarness();
  const svg = new File(['<svg><script>alert(1)</script></svg>'], 'x.svg', {
    type: 'image/svg+xml',
  });
  const response = await submit(env, { reference: svg });
  assert.equal(response.status, 422);
  assert.equal(commissions.length, 0);
  assert.equal(objects.size, 0);
});

test('rate limiting blocks submissions beyond the conservative window limit', async () => {
  const { env, commissions, objects } = createHarness();
  for (let index = 0; index < 5; index += 1) {
    const response = await submit(env);
    assert.equal(response.status, 200);
  }
  const blocked = await submit(env);
  assert.equal(blocked.status, 429);
  assert.equal(commissions.length, 5);
  for (const key of objects.keys()) assert.match(key, /^dev-outbox\//);
});

test('production refuses Turnstile test secrets and missing tokens without writes', async () => {
  const testSecret = createHarness({ ENVIRONMENT: 'production' });
  const response = await submit(testSecret.env);
  assert.equal(response.status, 400);
  assert.equal(testSecret.commissions.length, 0);
  assert.equal(testSecret.objects.size, 0);

  const missingToken = createHarness({
    ENVIRONMENT: 'production',
    TURNSTILE_SECRET_KEY: 'real-looking-secret',
  });
  const missingTokenResponse = await submit(missingToken.env, { turnstileToken: '' });
  assert.equal(missingTokenResponse.status, 400);
  assert.equal(missingToken.commissions.length, 0);
  assert.equal(missingToken.objects.size, 0);
});

test('invalid content type and unknown fields are rejected', async () => {
  const { env, commissions } = createHarness();
  const jsonResponse = await app.fetch(
    new Request('http://localhost/api/commissions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
    }),
    env,
  );
  assert.equal(jsonResponse.status, 400);

  const unknownFieldResponse = await submit(env, { extra: 'not-allowed' });
  assert.equal(unknownFieldResponse.status, 400);
  assert.equal(commissions.length, 0);
});
