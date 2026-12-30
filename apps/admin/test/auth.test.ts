import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  DEV_IDENTITY_EMAIL,
  isDevAuthMisconfigured,
  isEmailAllowed,
  isLocalHostname,
  normaliseTeamDomain,
  parseAllowlist,
  resolveDevIdentity,
  verifyAccessJwt,
} from '../src/worker/auth.ts';
import type { AppEnv } from '../src/worker/env.ts';

test('dev identity is accepted only in a dev build, development env and localhost', () => {
  const identity = resolveDevIdentity({
    isDevBuild: true,
    environment: 'development',
    hostname: '127.0.0.1',
  });
  assert.deepEqual(identity, { email: DEV_IDENTITY_EMAIL, isLocalDev: true });

  assert.equal(
    resolveDevIdentity({ isDevBuild: true, environment: 'development', hostname: 'localhost' })
      ?.email,
    DEV_IDENTITY_EMAIL,
  );
  assert.equal(
    resolveDevIdentity({ isDevBuild: true, environment: 'production', hostname: '127.0.0.1' }),
    null,
  );
  assert.equal(
    resolveDevIdentity({ isDevBuild: true, environment: undefined, hostname: '127.0.0.1' }),
    null,
  );
  assert.equal(
    resolveDevIdentity({
      isDevBuild: true,
      environment: 'development',
      hostname: 'admin.atelierotaku.es',
    }),
    null,
  );
  assert.equal(
    resolveDevIdentity({ isDevBuild: false, environment: 'development', hostname: 'localhost' }),
    null,
  );
});

test('production builds with development environment fail closed', () => {
  assert.equal(isDevAuthMisconfigured({ isDevBuild: false, environment: 'development' }), true);
  assert.equal(isDevAuthMisconfigured({ isDevBuild: false, environment: 'production' }), false);
  assert.equal(isDevAuthMisconfigured({ isDevBuild: false, environment: undefined }), false);
  assert.equal(isDevAuthMisconfigured({ isDevBuild: true, environment: 'development' }), false);
});

test('access allowlist parsing and matching are case-insensitive', () => {
  assert.deepEqual(parseAllowlist(' Owner@Example.com, dev@localhost ,, '), [
    'owner@example.com',
    'dev@localhost',
  ]);
  assert.equal(parseAllowlist(undefined).length, 0);
  assert.equal(isEmailAllowed('OWNER@example.com', ['owner@example.com']), true);
  assert.equal(isEmailAllowed('stranger@example.com', ['owner@example.com']), false);
});

test('team domain validation requires https and the local host check is strict', () => {
  assert.equal(
    normaliseTeamDomain('https://team.cloudflareaccess.com/'),
    'https://team.cloudflareaccess.com',
  );
  assert.equal(normaliseTeamDomain('http://team.cloudflareaccess.com'), null);
  assert.equal(normaliseTeamDomain(''), null);
  assert.equal(isLocalHostname('127.0.0.1'), true);
  assert.equal(isLocalHostname('localhost'), true);
  assert.equal(isLocalHostname('192.168.1.10'), false);
  assert.equal(isLocalHostname('localhost.evil.example'), false);
});

test('access JWT verification rejects missing or forged headers', async () => {
  const env: AppEnv = {
    DB: {} as D1Database,
    MEDIA_PUBLIC: {} as R2Bucket,
    MEDIA_PRIVATE: {} as R2Bucket,
    ENVIRONMENT: 'production',
    ADMIN_EMAILS: 'owner@example.com',
    ACCESS_TEAM_DOMAIN: 'https://team.cloudflareaccess.com',
    ACCESS_AUD: 'aud-tag',
  };
  const request = new Request('https://admin.atelierotaku.es/api/me');
  assert.equal(await verifyAccessJwt(request, env), null);

  const forged = new Request('https://admin.atelierotaku.es/api/me', {
    headers: { 'Cf-Access-Jwt-Assertion': 'not-a-jwt' },
  });
  assert.equal(await verifyAccessJwt(forged, env), null);

  const unconfigured = new Request('https://admin.atelierotaku.es/api/me', {
    headers: { 'Cf-Access-Jwt-Assertion': 'not-a-jwt' },
  });
  assert.equal(await verifyAccessJwt(unconfigured, { ...env, ADMIN_EMAILS: '' }), null);
});
