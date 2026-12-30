import type { CurrentPointer } from '@atelier/shared';
import type { PublishEventRow } from './repo.ts';

export const CONFIRMATION_WINDOW_MS = 5 * 60 * 1000;

export type PublishConfirmation =
  'not_published' | 'live' | 'pending' | 'unconfirmed' | 'hook_failed';

export type LatestPublishEvent = Pick<
  PublishEventRow,
  'status' | 'snapshot_revision' | 'requested_at' | 'confirmed_at' | 'note'
>;

export interface EvaluatePublishInput {
  latest: LatestPublishEvent | null;
  pointer: CurrentPointer | null;
  manifestRevision: string | null;
  manifestError: string | null;
  isDev: boolean;
  nowMs: number;
}

export interface PublishEvaluation {
  confirmation: PublishConfirmation;
  live: boolean;
  manifestRevision: string | null;
  manifestError: string | null;
  confirmationDeadline: string | null;
  markConfirmed: boolean;
}

export function evaluatePublish(input: EvaluatePublishInput): PublishEvaluation {
  const { latest, pointer, manifestRevision, manifestError, isDev, nowMs } = input;
  const base = {
    manifestRevision,
    manifestError,
    markConfirmed: false,
  };
  if (!latest) {
    return {
      ...base,
      confirmation: 'not_published',
      live: false,
      confirmationDeadline: null,
    };
  }
  const requestedMs = Date.parse(latest.requested_at);
  const hasRequestedMs = Number.isFinite(requestedMs);
  const confirmationDeadline = hasRequestedMs
    ? new Date(requestedMs + CONFIRMATION_WINDOW_MS).toISOString()
    : null;
  if (latest.status === 'hook_failed') {
    return {
      ...base,
      confirmation: 'hook_failed',
      live: false,
      confirmationDeadline,
    };
  }
  if (isDev) {
    const localLive = Boolean(
      pointer &&
        pointer.revision === latest.snapshot_revision &&
        (latest.status === 'requested' || latest.status === 'confirmed'),
    );
    return {
      ...base,
      confirmation: localLive ? 'live' : 'pending',
      live: localLive,
      confirmationDeadline,
    };
  }
  const manifestMatches = manifestError === null && manifestRevision === latest.snapshot_revision;
  if (latest.status === 'requested') {
    if (manifestMatches) {
      return {
        ...base,
        confirmation: 'live',
        live: true,
        confirmationDeadline,
        markConfirmed: true,
      };
    }
    if (hasRequestedMs && nowMs < requestedMs + CONFIRMATION_WINDOW_MS) {
      return {
        ...base,
        confirmation: 'pending',
        live: false,
        confirmationDeadline,
      };
    }
    return {
      ...base,
      confirmation: 'unconfirmed',
      live: false,
      confirmationDeadline,
    };
  }
  if (latest.status === 'confirmed' && manifestMatches) {
    return {
      ...base,
      confirmation: 'live',
      live: true,
      confirmationDeadline,
    };
  }
  return {
    ...base,
    confirmation: 'unconfirmed',
    live: false,
    confirmationDeadline,
  };
}
