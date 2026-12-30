import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CONFIRMATION_WINDOW_MS, evaluatePublish } from '../src/worker/publish-state.ts';

const REVISION = 'a'.repeat(64);
const OTHER_REVISION = 'b'.repeat(64);
const REQUESTED_AT = '2026-12-26T10:00:00.000Z';
const REQUESTED_MS = Date.parse(REQUESTED_AT);
const POINTER = {
  revision: REVISION,
  snapshotKey: `snapshots/${REVISION}.json`,
  publishedAt: REQUESTED_AT,
};

function event(overrides: Partial<Parameters<typeof evaluatePublish>[0]['latest']> = {}) {
  return {
    status: 'requested',
    snapshot_revision: REVISION,
    requested_at: REQUESTED_AT,
    confirmed_at: null,
    note: null,
    ...overrides,
  };
}

test('unpublished sites and hook failures are never reported live', () => {
  const empty = evaluatePublish({
    latest: null,
    pointer: null,
    manifestRevision: null,
    manifestError: null,
    isDev: false,
    nowMs: REQUESTED_MS,
  });
  assert.equal(empty.confirmation, 'not_published');
  assert.equal(empty.live, false);
  assert.equal(empty.confirmationDeadline, null);

  const failed = evaluatePublish({
    latest: event({ status: 'hook_failed' }),
    pointer: POINTER,
    manifestRevision: REVISION,
    manifestError: null,
    isDev: false,
    nowMs: REQUESTED_MS + 1000,
  });
  assert.equal(failed.confirmation, 'hook_failed');
  assert.equal(failed.live, false);
  assert.equal(failed.markConfirmed, false);
});

test('development mode confirms local publishes from the pointer', () => {
  const live = evaluatePublish({
    latest: event(),
    pointer: POINTER,
    manifestRevision: null,
    manifestError: null,
    isDev: true,
    nowMs: REQUESTED_MS + 1000,
  });
  assert.equal(live.confirmation, 'live');
  assert.equal(live.live, true);
  assert.equal(live.markConfirmed, false);

  const pending = evaluatePublish({
    latest: event({ snapshot_revision: OTHER_REVISION }),
    pointer: POINTER,
    manifestRevision: null,
    manifestError: null,
    isDev: true,
    nowMs: REQUESTED_MS + 1000,
  });
  assert.equal(pending.confirmation, 'pending');
  assert.equal(pending.live, false);
});

test('production confirms a requested revision only when build.json matches', () => {
  const confirmed = evaluatePublish({
    latest: event(),
    pointer: POINTER,
    manifestRevision: REVISION,
    manifestError: null,
    isDev: false,
    nowMs: REQUESTED_MS + 1000,
  });
  assert.equal(confirmed.confirmation, 'live');
  assert.equal(confirmed.live, true);
  assert.equal(confirmed.markConfirmed, true);

  const pending = evaluatePublish({
    latest: event(),
    pointer: POINTER,
    manifestRevision: OTHER_REVISION,
    manifestError: null,
    isDev: false,
    nowMs: REQUESTED_MS + CONFIRMATION_WINDOW_MS - 1,
  });
  assert.equal(pending.confirmation, 'pending');
  assert.equal(pending.live, false);
  assert.equal(
    pending.confirmationDeadline,
    new Date(REQUESTED_MS + CONFIRMATION_WINDOW_MS).toISOString(),
  );

  const unconfirmed = evaluatePublish({
    latest: event(),
    pointer: POINTER,
    manifestRevision: OTHER_REVISION,
    manifestError: null,
    isDev: false,
    nowMs: REQUESTED_MS + CONFIRMATION_WINDOW_MS,
  });
  assert.equal(unconfirmed.confirmation, 'unconfirmed');
  assert.equal(unconfirmed.live, false);
  assert.equal(unconfirmed.markConfirmed, false);
});

test('manifest failures stay pending briefly and never confirm a build', () => {
  const pending = evaluatePublish({
    latest: event(),
    pointer: POINTER,
    manifestRevision: null,
    manifestError: 'No se pudo leer build.json',
    isDev: false,
    nowMs: REQUESTED_MS + 1000,
  });
  assert.equal(pending.confirmation, 'pending');
  assert.equal(pending.markConfirmed, false);

  const late = evaluatePublish({
    latest: event(),
    pointer: POINTER,
    manifestRevision: null,
    manifestError: 'No se pudo leer build.json',
    isDev: false,
    nowMs: REQUESTED_MS + CONFIRMATION_WINDOW_MS + 1,
  });
  assert.equal(late.confirmation, 'unconfirmed');
  assert.equal(late.live, false);
  assert.equal(late.manifestError, 'No se pudo leer build.json');

  const previouslyConfirmed = evaluatePublish({
    latest: event({ status: 'confirmed', confirmed_at: REQUESTED_AT }),
    pointer: POINTER,
    manifestRevision: OTHER_REVISION,
    manifestError: null,
    isDev: false,
    nowMs: REQUESTED_MS + 1000,
  });
  assert.equal(previouslyConfirmed.confirmation, 'unconfirmed');
  assert.equal(previouslyConfirmed.live, false);
});
