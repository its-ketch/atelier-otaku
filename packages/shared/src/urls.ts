import { z } from './zod.ts';

const WALLAPOP_HOSTS = ['es.wallapop.com'] as const;
const INSTAGRAM_HOSTS = [
  'instagram.com',
  'www.instagram.com',
  'instagr.am',
  'www.instagr.am',
] as const;
const INSTAGRAM_DM_HOSTS = ['ig.me', 'instagram.com', 'www.instagram.com'] as const;
const TIKTOK_HOSTS = ['tiktok.com', 'www.tiktok.com'] as const;
const X_HOSTS = ['x.com', 'www.x.com', 'twitter.com', 'www.twitter.com'] as const;

export type UrlPolicy = (host: string) => boolean;

export function hostMatcher(hosts: readonly string[]): UrlPolicy {
  const allowed = new Set(hosts);
  return (host) => allowed.has(host);
}

export function isAllowedHttpsUrl(value: string, allowHost: UrlPolicy): boolean {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  if (url.protocol !== 'https:') return false;
  if (url.username !== '' || url.password !== '') return false;
  if (url.port !== '') return false;
  return allowHost(url.hostname.toLowerCase());
}

function safeUrlSchema(allowHost: UrlPolicy, label: string) {
  return z
    .string()
    .trim()
    .min(1)
    .max(500)
    .refine((value) => isAllowedHttpsUrl(value, allowHost), {
      message: `Debe ser una URL HTTPS válida de ${label}`,
    });
}

export const wallapopUrlSchema = safeUrlSchema(hostMatcher(WALLAPOP_HOSTS), 'Wallapop');
export const instagramUrlSchema = safeUrlSchema(hostMatcher(INSTAGRAM_HOSTS), 'Instagram');
export const instagramDmUrlSchema = safeUrlSchema(hostMatcher(INSTAGRAM_DM_HOSTS), 'Instagram');
export const tiktokUrlSchema = safeUrlSchema(hostMatcher(TIKTOK_HOSTS), 'TikTok');
export const xUrlSchema = safeUrlSchema(hostMatcher(X_HOSTS), 'X');

export const instagramHandlePattern = /^[A-Za-z0-9._]{1,30}$/;
