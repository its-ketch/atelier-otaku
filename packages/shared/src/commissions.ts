import { MAX_COMMISSION_IMAGE_BYTES } from './constants.ts';
import { instagramHandlePattern } from './urls.ts';
import { z } from './zod.ts';

export const COMMISSION_RATE_LIMIT_WINDOW_MS = 10 * 60 * 1000;
export const COMMISSION_RATE_LIMIT_MAX = 5;
export const MAX_COMMISSION_REQUEST_BYTES = MAX_COMMISSION_IMAGE_BYTES + 512 * 1024;
export const DEFAULT_ADMIN_BASE_URL = 'https://admin.atelierotaku.es';
export const TURNSTILE_SITEVERIFY_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';

export type ContactType = 'email' | 'instagram';

export const COMMISSION_STATUSES = ['new', 'replied', 'archived'] as const;
export type CommissionStatus = (typeof COMMISSION_STATUSES)[number];
export const commissionStatusSchema = z.enum(COMMISSION_STATUSES);
export const commissionStatusUpdateSchema = z.object({ status: commissionStatusSchema }).strict();

export interface NormalisedContact {
  contact: string;
  contactType: ContactType;
}

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function normaliseContact(raw: string): NormalisedContact | null {
  const trimmed = raw.trim();
  if (trimmed.length === 0) return null;
  if (trimmed.includes('@') && !trimmed.startsWith('@')) {
    const email = trimmed.toLowerCase();
    if (email.length > 254 || !emailPattern.test(email)) return null;
    return { contact: email, contactType: 'email' };
  }
  const handle = trimmed.replace(/^@+/, '');
  if (!instagramHandlePattern.test(handle)) return null;
  return { contact: handle, contactType: 'instagram' };
}

export const commissionSubmissionSchema = z
  .object({
    name: z.string().trim().min(2).max(80),
    contact: z.string().trim().min(3).max(120),
    message: z.string().trim().min(20).max(2000),
    budget: z.string().trim().max(80).nullable().optional(),
    consent: z.literal(true),
  })
  .strict()
  .superRefine((value, ctx) => {
    if (normaliseContact(value.contact) === null) {
      ctx.addIssue({
        code: 'custom',
        path: ['contact'],
        message: 'Introduce un email válido o un usuario de Instagram',
      });
    }
  });

export type CommissionSubmission = z.infer<typeof commissionSubmissionSchema>;

export const HONEYPOT_FIELD = 'website';
export const MIN_FORM_FILL_MS = 2500;

export function isHoneypotFilled(value: string | null | undefined): boolean {
  return typeof value === 'string' && value.trim().length > 0;
}

export function isSubmissionTooFast(
  startedAt: number,
  now: number,
  minimumMs = MIN_FORM_FILL_MS,
): boolean {
  if (!Number.isFinite(startedAt) || !Number.isFinite(now)) return true;
  return now - startedAt < minimumMs;
}

export async function hashRateLimitKey(ip: string, salt: string): Promise<string> {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(salt),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const signature = await crypto.subtle.sign('HMAC', key, encoder.encode(ip));
  return [...new Uint8Array(signature)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

export function instagramProfileUrl(handle: string): string {
  return `https://www.instagram.com/${encodeURIComponent(handle)}/`;
}

export function instagramDmUrlForHandle(handle: string): string {
  return `https://ig.me/m/${encodeURIComponent(handle)}`;
}

export function rateLimitWindowStart(
  now: number,
  windowMs = COMMISSION_RATE_LIMIT_WINDOW_MS,
): number {
  return Math.floor(now / windowMs) * windowMs;
}

export function isRateLimited(count: number, max = COMMISSION_RATE_LIMIT_MAX): boolean {
  return !Number.isFinite(count) || count > max;
}

export function isTurnstileTestSecret(secret: string): boolean {
  return /^[123]x0+AA$/.test(secret);
}

export interface TurnstileResult {
  ok: boolean;
  errorCodes: string[];
}

export async function verifyTurnstileToken(input: {
  secret: string | undefined;
  token: string | undefined;
  environment: string | undefined;
  fetchImpl?: typeof fetch;
}): Promise<TurnstileResult> {
  const secret = input.secret?.trim() ?? '';
  if (secret.length === 0) return { ok: false, errorCodes: ['missing-secret'] };
  if (isTurnstileTestSecret(secret)) {
    if (input.environment !== 'development') {
      return { ok: false, errorCodes: ['test-secret-forbidden'] };
    }
    return { ok: true, errorCodes: [] };
  }
  const token = input.token?.trim() ?? '';
  if (token.length === 0) return { ok: false, errorCodes: ['missing-input-response'] };
  const fetcher = input.fetchImpl ?? fetch;
  try {
    const body = new URLSearchParams({ secret, response: token });
    const response = await fetcher(TURNSTILE_SITEVERIFY_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body,
    });
    if (!response.ok) return { ok: false, errorCodes: [`http-${response.status}`] };
    const data: unknown = await response.json();
    if (data !== null && typeof data === 'object' && 'success' in data && data.success === true) {
      return { ok: true, errorCodes: [] };
    }
    const errorCodes =
      data !== null &&
      typeof data === 'object' &&
      'error-codes' in data &&
      Array.isArray(data['error-codes'])
        ? data['error-codes'].filter((code): code is string => typeof code === 'string')
        : ['verification-failed'];
    return { ok: false, errorCodes };
  } catch {
    return { ok: false, errorCodes: ['verification-unavailable'] };
  }
}

export interface CommissionNotificationRequest {
  id: string;
  name: string;
  contact: string;
  contactType: ContactType;
  message: string;
  budget: string | null;
  createdAt: string;
}

export interface CommissionEmailConfig {
  from: string;
  to: string;
  adminBaseUrl?: string;
}

export interface CommissionEmailPayload {
  from: string;
  to: string[];
  subject: string;
  text: string;
  reply_to?: string;
}

export function buildCommissionEmailPayload(
  request: CommissionNotificationRequest,
  config: CommissionEmailConfig,
): CommissionEmailPayload {
  const baseUrl = (config.adminBaseUrl ?? DEFAULT_ADMIN_BASE_URL).replace(/\/+$/, '');
  const lines = [
    `Nueva solicitud de encargo de ${request.name}`,
    '',
    `Contacto (${request.contactType === 'email' ? 'email' : 'Instagram'}): ${request.contact}`,
    ...(request.budget ? [`Presupuesto orientativo: ${request.budget}`] : []),
    '',
    'Idea:',
    request.message,
    '',
    `Recibida: ${request.createdAt}`,
    `Abrir en el panel: ${baseUrl}/solicitudes/${encodeURIComponent(request.id)}`,
  ];
  const payload: CommissionEmailPayload = {
    from: config.from,
    to: [config.to],
    subject: `Nueva solicitud de encargo — ${request.name}`,
    text: lines.join('\n'),
  };
  if (request.contactType === 'email') payload.reply_to = request.contact;
  return payload;
}

export async function sendCommissionEmail(
  payload: CommissionEmailPayload,
  apiKey: string | undefined,
  fetchImpl: typeof fetch = fetch,
): Promise<{ ok: boolean; error?: string }> {
  const key = apiKey?.trim() ?? '';
  if (key.length === 0) return { ok: false, error: 'Resend no está configurado' };
  try {
    const response = await fetchImpl('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${key}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    });
    if (!response.ok) return { ok: false, error: `Resend respondió ${response.status}` };
    return { ok: true };
  } catch {
    return { ok: false, error: 'No se pudo conectar con Resend' };
  }
}
