import {
  buildCommissionEmailPayload,
  commissionSubmissionSchema,
  hashRateLimitKey,
  inspectImageHeader,
  isHoneypotFilled,
  isRateLimited,
  isSubmissionTooFast,
  MAX_COMMISSION_IMAGE_BYTES,
  MAX_SOURCE_DIMENSION,
  mimeTypeForImage,
  normaliseContact,
  parseBoundedMultipartFormData,
  rateLimitWindowStart,
  sendCommissionEmail,
  verifyTurnstileToken,
} from '@atelier/shared';
import { type Context, Hono } from 'hono';
import type { PublicAppBindings } from './env.ts';

const GENERIC_ERROR =
  'No se pudo enviar la solicitud. Inténtalo de nuevo o escríbeme por Instagram.';
const ALLOWED_FIELDS = new Set([
  'name',
  'contact',
  'message',
  'budget',
  'consent',
  'website',
  'startedAt',
  'turnstileToken',
  'reference',
]);

function nowIso(): string {
  return new Date().toISOString();
}

const app = new Hono<PublicAppBindings>();

const UUID_PATTERN = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const PUBLIC_MEDIA_KEY_PATTERN = new RegExp(
  `^(?:products\\/${UUID_PATTERN}\\/${UUID_PATTERN}\\/\\d+\\.(?:webp|jpg|jpeg|png)|content\\/${UUID_PATTERN}\\/\\d+\\.(?:webp|jpg|jpeg|png))$`,
  'i',
);

export function isPublicMediaKey(key: string): boolean {
  return PUBLIC_MEDIA_KEY_PATTERN.test(key);
}

function mediaContentType(key: string): string {
  const lower = key.toLowerCase();
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  return 'application/octet-stream';
}

app.get('/media/*', async (c) => {
  const bucket = c.env.MEDIA_PUBLIC;
  if (!bucket) return c.text('No encontrado', 404);
  const rawKey = new URL(c.req.url).pathname.slice('/media/'.length);
  let key: string;
  try {
    key = decodeURIComponent(rawKey);
  } catch {
    return c.text('No encontrado', 404);
  }
  if (!isPublicMediaKey(key)) return c.text('No encontrado', 404);
  const object = await bucket.get(key);
  if (!object) return c.text('No encontrado', 404);
  const headers = new Headers();
  object.writeHttpMetadata(headers);
  headers.set('Content-Type', headers.get('Content-Type') ?? mediaContentType(key));
  if (!headers.has('Cache-Control')) {
    headers.set('Cache-Control', 'public, max-age=31536000, immutable');
  }
  headers.set('X-Content-Type-Options', 'nosniff');
  headers.set('X-Robots-Tag', 'noindex, nofollow');
  headers.set('ETag', object.httpEtag);
  return new Response(object.body, { status: 200, headers });
});

app.use('/api/*', async (c, next) => {
  await next();
  c.header('Cache-Control', 'no-store');
  c.header('X-Content-Type-Options', 'nosniff');
  c.header('Referrer-Policy', 'no-referrer');
  c.header('X-Frame-Options', 'DENY');
});

async function rejectInvalidImage(c: Context<PublicAppBindings>) {
  return c.json({ error: 'La imagen de referencia debe ser un JPEG, PNG o WebP válido.' }, 422);
}

app.post('/api/commissions', async (c) => {
  const parsedForm = await parseBoundedMultipartFormData(
    c.req.raw,
    MAX_COMMISSION_IMAGE_BYTES + 512 * 1024,
  );
  if (!parsedForm.ok) {
    if (parsedForm.status === 413) {
      return c.json({ error: 'La solicitud supera el tamaño máximo permitido.' }, 413);
    }
    return c.json({ error: 'La solicitud no tiene un formato válido.' }, 400);
  }
  const form = parsedForm.form;
  const seenFields = new Set<string>();
  for (const [key] of form.entries()) {
    if (!ALLOWED_FIELDS.has(key) || seenFields.has(key)) {
      return c.json({ error: 'La solicitud no tiene un formato válido.' }, 400);
    }
    seenFields.add(key);
  }
  const text = (name: string): string | null => {
    const value = form.get(name);
    if (value === null) return '';
    return typeof value === 'string' ? value : null;
  };
  const name = text('name');
  const contact = text('contact');
  const message = text('message');
  const budgetRaw = text('budget');
  const consentRaw = text('consent');
  const website = text('website');
  const startedAtRaw = text('startedAt');
  const turnstileToken = text('turnstileToken');
  if (
    name === null ||
    contact === null ||
    message === null ||
    budgetRaw === null ||
    consentRaw === null ||
    website === null ||
    startedAtRaw === null ||
    turnstileToken === null
  ) {
    return c.json({ error: 'La solicitud no tiene un formato válido.' }, 400);
  }

  if (isHoneypotFilled(website)) {
    return c.json({ ok: true });
  }

  const now = Date.now();
  const startedAt = Number(startedAtRaw);
  if (
    startedAtRaw.trim().length === 0 ||
    !Number.isFinite(startedAt) ||
    isSubmissionTooFast(startedAt, now)
  ) {
    return c.json({ error: GENERIC_ERROR }, 400);
  }

  const budget = budgetRaw.trim();
  const parsed = commissionSubmissionSchema.safeParse({
    name,
    contact,
    message,
    budget: budget.length > 0 ? budget : null,
    consent: consentRaw === 'true',
  });
  if (!parsed.success) {
    return c.json({ error: 'Revisa los datos del formulario antes de enviar.' }, 422);
  }
  const normalised = normaliseContact(parsed.data.contact);
  if (!normalised) {
    return c.json({ error: 'Revisa los datos del formulario antes de enviar.' }, 422);
  }

  const turnstile = await verifyTurnstileToken({
    secret: c.env.TURNSTILE_SECRET_KEY,
    token: turnstileToken,
    environment: c.env.ENVIRONMENT,
  });
  if (!turnstile.ok) {
    return c.json(
      {
        error:
          'No se pudo completar la verificación anti-spam. Recarga la página o escríbeme por Instagram.',
      },
      400,
    );
  }

  const salt =
    c.env.RATE_LIMIT_SALT?.trim() ||
    (c.env.ENVIRONMENT === 'development' ? 'local-dev-rate-limit-salt' : '');
  if (salt.length === 0) {
    return c.json({ error: GENERIC_ERROR }, 503);
  }
  const ip =
    c.req.header('cf-connecting-ip')?.trim() ||
    c.req.header('x-forwarded-for')?.split(',')[0]?.trim() ||
    'local';
  const keyHash = await hashRateLimitKey(ip, salt);
  const windowStart = new Date(rateLimitWindowStart(now)).toISOString();
  const timestamp = nowIso();
  await c.env.DB.prepare(
    `INSERT INTO commission_rate_limits (key_hash, window_start, count, updated_at)
     VALUES (?, ?, 1, ?)
     ON CONFLICT(key_hash, window_start)
     DO UPDATE SET count = count + 1, updated_at = excluded.updated_at`,
  )
    .bind(keyHash, windowStart, timestamp)
    .run();
  const limitRow = await c.env.DB.prepare(
    'SELECT count FROM commission_rate_limits WHERE key_hash = ? AND window_start = ?',
  )
    .bind(keyHash, windowStart)
    .first<{ count: number }>();
  if (isRateLimited(Number(limitRow?.count ?? 0))) {
    return c.json(
      {
        error:
          'Has enviado demasiadas solicitudes en poco tiempo. Espera unos minutos o escríbeme por Instagram.',
      },
      429,
    );
  }
  const purgeBefore = new Date(now - 24 * 60 * 60 * 1000).toISOString();
  await c.env.DB.prepare('DELETE FROM commission_rate_limits WHERE window_start < ?')
    .bind(purgeBefore)
    .run();

  const referenceEntry = form.get('reference');
  let referenceFile: File | null = null;
  if (referenceEntry !== null) {
    if (typeof referenceEntry === 'string' || referenceEntry.size <= 0) {
      return rejectInvalidImage(c);
    }
    if (referenceEntry.size > MAX_COMMISSION_IMAGE_BYTES) {
      return c.json({ error: 'La imagen de referencia debe pesar como máximo 5 MB.' }, 413);
    }
    referenceFile = referenceEntry;
  }

  let referenceBytes: Uint8Array | null = null;
  let referenceFormat: 'jpeg' | 'png' | 'webp' | null = null;
  if (referenceFile) {
    try {
      const bytes = new Uint8Array(await referenceFile.arrayBuffer());
      if (bytes.byteLength <= 0 || bytes.byteLength > MAX_COMMISSION_IMAGE_BYTES) {
        return c.json({ error: 'La imagen de referencia debe pesar como máximo 5 MB.' }, 413);
      }
      const header = inspectImageHeader(bytes);
      if (!header || header.width > MAX_SOURCE_DIMENSION || header.height > MAX_SOURCE_DIMENSION) {
        return rejectInvalidImage(c);
      }
      referenceBytes = bytes;
      referenceFormat = header.format;
    } catch {
      return rejectInvalidImage(c);
    }
  }

  const id = crypto.randomUUID();
  const createdAt = timestamp;
  const referenceImageKey =
    referenceBytes && referenceFormat
      ? `commissions/${id}/${crypto.randomUUID()}.${referenceFormat === 'jpeg' ? 'jpg' : referenceFormat}`
      : null;
  if (referenceImageKey && referenceBytes && referenceFormat) {
    try {
      await c.env.MEDIA_PRIVATE.put(referenceImageKey, referenceBytes, {
        httpMetadata: { contentType: mimeTypeForImage(referenceFormat) },
      });
    } catch {
      return c.json({ error: GENERIC_ERROR }, 500);
    }
  }

  try {
    await c.env.DB.prepare(
      `INSERT INTO commission_requests
       (id, name, contact, contact_type, message, budget, reference_image_key, status,
        consent_at, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'new', ?, ?, ?)`,
    )
      .bind(
        id,
        parsed.data.name,
        normalised.contact,
        normalised.contactType,
        parsed.data.message,
        parsed.data.budget ?? null,
        referenceImageKey,
        createdAt,
        createdAt,
        createdAt,
      )
      .run();
  } catch (error) {
    if (referenceImageKey) {
      await c.env.MEDIA_PRIVATE.delete(referenceImageKey).catch(() => undefined);
    }
    throw error;
  }

  const from = c.env.RESEND_FROM_EMAIL?.trim() ?? '';
  const to = c.env.COMMISSION_NOTIFICATION_EMAIL?.trim() ?? '';
  const payload = buildCommissionEmailPayload(
    {
      id,
      name: parsed.data.name,
      contact: normalised.contact,
      contactType: normalised.contactType,
      message: parsed.data.message,
      budget: parsed.data.budget ?? null,
      createdAt,
    },
    { from, to },
  );
  if (c.env.ENVIRONMENT === 'development') {
    try {
      await c.env.MEDIA_PRIVATE.put(`dev-outbox/${id}.json`, JSON.stringify(payload), {
        httpMetadata: { contentType: 'application/json; charset=utf-8' },
      });
    } catch {
      console.error('No se pudo escribir la notificación en el outbox local');
    }
  } else if (from.length > 0 && to.length > 0) {
    const emailResult = await sendCommissionEmail(payload, c.env.RESEND_API_KEY);
    if (!emailResult.ok) {
      console.error('No se pudo enviar la notificación de encargo', emailResult.error ?? 'error');
    }
  } else {
    console.error('Notificación de encargo no configurada');
  }

  return c.json({ ok: true });
});

app.onError((error, c) => {
  console.error(
    'Error en la API pública de encargos',
    error instanceof Error ? error.name : 'error',
  );
  return c.json({ error: GENERIC_ERROR }, 500);
});

app.notFound((c) => c.json({ error: 'No encontrado' }, 404));

export default app;
