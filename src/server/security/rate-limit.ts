import 'server-only';

import { sha256Hex } from './crypto';

/**
 * Fixed-window rate limiter with a pluggable store.
 *
 * Production counts in Postgres (`postgres-rate-limit-store.ts`), so every server instance
 * shares one count. Development and tests count in process. `setRateLimitStore` swaps in
 * another store, such as Redis, if the per-check query ever becomes the bottleneck.
 *
 * Identifiers are hashed before they become keys so raw IPs and email addresses are
 * never held in the limiter's memory or persisted.
 */

export interface RateLimitStore {
  /** Atomically increment `key` and return the new count plus the window reset time. */
  increment(key: string, windowMs: number): Promise<{ count: number; resetAt: number }>;
  reset(key: string): Promise<void>;
}

class InMemoryRateLimitStore implements RateLimitStore {
  #buckets = new Map<string, { count: number; resetAt: number }>();
  #lastSweep = 0;

  async increment(key: string, windowMs: number) {
    const now = Date.now();
    this.#sweep(now);

    const existing = this.#buckets.get(key);
    if (!existing || existing.resetAt <= now) {
      const fresh = { count: 1, resetAt: now + windowMs };
      this.#buckets.set(key, fresh);
      return fresh;
    }

    existing.count += 1;
    return existing;
  }

  async reset(key: string) {
    this.#buckets.delete(key);
  }

  /** Bounded cleanup so a flood of unique keys cannot grow the map without limit. */
  #sweep(now: number) {
    if (now - this.#lastSweep < 30_000) return;
    this.#lastSweep = now;
    for (const [key, bucket] of this.#buckets) {
      if (bucket.resetAt <= now) this.#buckets.delete(key);
    }
  }
}

let store: RateLimitStore | null = null;

/**
 * Chosen on first use rather than at import, and the database store loaded on demand, so
 * importing this module never needs a database.
 */
async function activeStore(): Promise<RateLimitStore> {
  if (store) return store;
  const memory = new InMemoryRateLimitStore();
  if (process.env.NODE_ENV !== 'production' || !process.env.DATABASE_URL) return (store = memory);

  const { createPostgresRateLimitStore } = await import('./postgres-rate-limit-store');
  // Another request may have chosen while this one was importing.
  return (store ??= createPostgresRateLimitStore(memory));
}

export function setRateLimitStore(next: RateLimitStore): void {
  store = next;
}

export interface RateLimitRule {
  /** Stable name, forms part of the key so rules never collide. */
  name: string;
  limit: number;
  windowMs: number;
}

/** Tuned per-endpoint. Authentication limits are deliberately tight. */
export const RATE_LIMITS = {
  login: { name: 'login', limit: 5, windowMs: 15 * 60_000 },
  /**
   * Every sign-in from one address, whichever accounts it names. `login` is keyed on
   * address + email, so on its own it lets one machine try a leaked list of thousands of
   * accounts. Loose enough for a mobile carrier's shared address.
   */
  loginSource: { name: 'login-source', limit: 60, windowMs: 15 * 60_000 },
  register: { name: 'register', limit: 3, windowMs: 60 * 60_000 },
  passwordReset: { name: 'password-reset', limit: 3, windowMs: 60 * 60_000 },
  /**
   * Submitting a token from an emailed link. The token is 256 random bits, so this bounds
   * wasted work rather than guessing, and must not block people sharing an address.
   */
  emailedToken: { name: 'emailed-token', limit: 30, windowMs: 15 * 60_000 },
  /** Each one is stored, up to 4 MB. */
  resumeUpload: { name: 'resume-upload', limit: 20, windowMs: 60 * 60_000 },
  enquiry: { name: 'enquiry', limit: 10, windowMs: 60 * 60_000 },
  search: { name: 'search', limit: 60, windowMs: 60_000 },
  // Matches the quota the listing assistant shows the visitor.
  listingQuestion: { name: 'listing-question', limit: 5, windowMs: 60 * 60_000 },
  api: { name: 'api', limit: 120, windowMs: 60_000 },
  // Declared by the foundation workstream for the endpoints 03–07 add, so no feature
  // branch has to edit this shared file.
  emailVerification: { name: 'email-verification', limit: 5, windowMs: 60 * 60_000 },
  /** Saves, saved searches and alert settings — the caller's own data. */
  accountWrite: { name: 'account-write', limit: 60, windowMs: 60_000 },
  adminWrite: { name: 'admin-write', limit: 120, windowMs: 60_000 },
  mediaSign: { name: 'media-sign', limit: 60, windowMs: 60_000 },
  /**
   * Sending to everyone, or a test to oneself. Tight because each one reaches real inboxes:
   * a double-click or a stuck retry must not become a second broadcast.
   */
  broadcast: { name: 'broadcast', limit: 20, windowMs: 60 * 60_000 },
  cron: { name: 'cron', limit: 10, windowMs: 60_000 },
  // Generous: SES delivers bounce and complaint notifications in bursts.
  webhook: { name: 'webhook', limit: 600, windowMs: 60_000 },
} as const satisfies Record<string, RateLimitRule>;

export interface RateLimitResult {
  allowed: boolean;
  limit: number;
  remaining: number;
  resetAt: number;
  retryAfterSeconds: number;
}

export async function checkRateLimit(rule: RateLimitRule, identifier: string): Promise<RateLimitResult> {
  const key = `${rule.name}:${await sha256Hex(identifier)}`;
  const { count, resetAt } = await (await activeStore()).increment(key, rule.windowMs);

  const allowed = count <= rule.limit;
  return {
    allowed,
    limit: rule.limit,
    remaining: Math.max(0, rule.limit - count),
    resetAt,
    retryAfterSeconds: Math.max(1, Math.ceil((resetAt - Date.now()) / 1000)),
  };
}

export async function resetRateLimit(rule: RateLimitRule, identifier: string): Promise<void> {
  await (await activeStore()).reset(`${rule.name}:${await sha256Hex(identifier)}`);
}

export function rateLimitHeaders(result: RateLimitResult): Record<string, string> {
  return {
    'RateLimit-Limit': String(result.limit),
    'RateLimit-Remaining': String(result.remaining),
    'RateLimit-Reset': String(Math.ceil((result.resetAt - Date.now()) / 1000)),
    ...(result.allowed ? {} : { 'Retry-After': String(result.retryAfterSeconds) }),
  };
}
