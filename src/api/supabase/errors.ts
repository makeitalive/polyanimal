// Turns Supabase / PostgREST / Auth errors into the ApiError codes the UI already understands.
//
// The database raises business-rule failures as  RAISE EXCEPTION '<friendly message>' USING HINT = '<api code>'
// (see supabase/migrations/0005_functions.sql), so the hint IS the ApiError code and the message is safe to show.

import { ApiError, type ApiErrorCode } from '@/types';

const CODES: readonly ApiErrorCode[] = [
  'not_signed_in', 'forbidden', 'not_found', 'validation', 'conflict', 'not_enough_coins', 'already_done', 'level_locked',
  'payments_disabled', 'payouts_disabled', 'unsupported', 'suspended', 'network',
];
const isApiCode = (v: unknown): v is ApiErrorCode => typeof v === 'string' && (CODES as readonly string[]).includes(v);

export interface RawError {
  message?: string;
  code?: string;
  hint?: string | null;
  details?: string | null;
  status?: number;
  name?: string;
}

const GENERIC = 'Something went wrong. Please try again in a moment.';

export function toApiError(e: unknown): ApiError {
  if (e instanceof ApiError) return e;
  const err = (e ?? {}) as RawError;
  const message = typeof err.message === 'string' ? err.message : '';

  // 1. a rule raised by our own functions
  if (isApiCode(err.hint)) return new ApiError(err.hint, message || GENERIC);

  // 2. auth service errors (supabase-js Auth)
  switch (err.code) {
    case 'invalid_credentials': return new ApiError('validation', 'That email or password is not right.');
    case 'email_not_confirmed': return new ApiError('validation', 'Please confirm your email first — check your inbox.');
    case 'user_already_exists':
    case 'email_exists': return new ApiError('conflict', 'An account with that email already exists. Try signing in instead.');
    case 'weak_password': return new ApiError('validation', message || 'Please choose a stronger password.');
    case 'over_request_rate_limit':
    case 'over_email_send_rate_limit': return new ApiError('validation', 'Too many attempts. Please wait a minute and try again.');
    case 'signup_disabled': return new ApiError('forbidden', 'Sign-ups are switched off right now.');
  }

  // 3. Postgres / PostgREST
  switch (err.code) {
    case '42501': return new ApiError('forbidden', 'You don’t have permission to do that.');
    case 'PGRST301':
    case 'PGRST303': return new ApiError('not_signed_in', 'Your session has expired. Please sign in again.');
    case 'PGRST116': return new ApiError('not_found', 'We couldn’t find that.');
    case '23505': return new ApiError('conflict', 'That has already been recorded.');
    case '23514': return new ApiError('validation', /violates check constraint/i.test(message) ? 'That isn’t allowed.' : message || 'That isn’t allowed.');
    case '23503': return new ApiError('validation', 'That refers to something that doesn’t exist.');
    case '22P02': return new ApiError('validation', 'Some of that input isn’t valid.');
  }
  if (err.status === 401 || /jwt/i.test(message)) return new ApiError('not_signed_in', 'Your session has expired. Please sign in again.');

  // 4. offline / DNS / CORS
  if (err.name === 'TypeError' || /failed to fetch|network|load failed/i.test(message) || err.status === 0) {
    return new ApiError('network', 'We couldn’t reach the server. Check your connection and try again.');
  }

  // Anything else is unexpected: show a calm message, keep the detail for the console.
  if (typeof console !== 'undefined') console.error('[api] unexpected error', e);
  return new ApiError('network', GENERIC);
}
