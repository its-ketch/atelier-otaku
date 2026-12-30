import { createRemoteJWKSet, jwtVerify } from 'jose';
import type { AdminIdentity, AppEnv } from './env.ts';

export interface DevAuthContext {
  isDevBuild: boolean;
  environment: string | undefined;
  hostname: string;
}

export const DEV_IDENTITY_EMAIL = 'dev@localhost';

export function isLocalHostname(hostname: string): boolean {
  return hostname === 'localhost' || hostname === '127.0.0.1';
}

export function resolveDevIdentity(context: DevAuthContext): AdminIdentity | null {
  if (!context.isDevBuild) return null;
  if (context.environment !== 'development') return null;
  if (!isLocalHostname(context.hostname)) return null;
  return { email: DEV_IDENTITY_EMAIL, isLocalDev: true };
}

export function isDevAuthMisconfigured(context: {
  isDevBuild: boolean;
  environment: string | undefined;
}): boolean {
  return !context.isDevBuild && context.environment === 'development';
}

export function parseAllowlist(raw: string | undefined): string[] {
  if (!raw) return [];
  return raw
    .split(',')
    .map((entry) => entry.trim().toLowerCase())
    .filter((entry) => entry.length > 0);
}

export function isEmailAllowed(email: string, allowlist: readonly string[]): boolean {
  return allowlist.includes(email.trim().toLowerCase());
}

const jwksCache = new Map<string, ReturnType<typeof createRemoteJWKSet>>();

export function normaliseTeamDomain(raw: string | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim().replace(/\/+$/, '');
  if (!trimmed.startsWith('https://')) return null;
  try {
    const url = new URL(trimmed);
    if (url.protocol !== 'https:' || url.username || url.password) return null;
    return trimmed;
  } catch {
    return null;
  }
}

function getJwks(teamDomain: string): ReturnType<typeof createRemoteJWKSet> {
  const cached = jwksCache.get(teamDomain);
  if (cached) return cached;
  const jwks = createRemoteJWKSet(new URL(`${teamDomain}/cdn-cgi/access/certs`));
  jwksCache.set(teamDomain, jwks);
  return jwks;
}

export async function verifyAccessJwt(
  request: Request,
  env: AppEnv,
): Promise<AdminIdentity | null> {
  const token = request.headers.get('Cf-Access-Jwt-Assertion');
  if (!token) return null;
  const teamDomain = normaliseTeamDomain(env.ACCESS_TEAM_DOMAIN);
  const audience = env.ACCESS_AUD?.trim();
  const allowlist = parseAllowlist(env.ADMIN_EMAILS);
  if (!teamDomain || !audience || allowlist.length === 0) return null;

  try {
    const { payload } = await jwtVerify(token, getJwks(teamDomain), {
      issuer: teamDomain,
      audience,
      algorithms: ['RS256'],
      clockTolerance: 5,
    });
    const email = typeof payload.email === 'string' ? payload.email.trim().toLowerCase() : '';
    if (!email || !isEmailAllowed(email, allowlist)) return null;
    return { email, isLocalDev: false };
  } catch {
    return null;
  }
}
