'use client';

import { useSyncExternalStore } from 'react';

function subscribe(onChange: () => void): () => void {
  window.addEventListener('hashchange', onChange);
  return () => window.removeEventListener('hashchange', onChange);
}

const readToken = () => new URLSearchParams(window.location.hash.slice(1)).get('token') ?? '';

/**
 * The token from an emailed link (`/reset-password#token=…`). It travels in the fragment,
 * which browsers never send to a server — see `auth-emails.ts`.
 *
 * `null` until the browser has taken over from the server-rendered page, then the token, or
 * `''` when the link has none.
 */
export function useLinkToken(): string | null {
  return useSyncExternalStore(subscribe, readToken, () => null);
}
