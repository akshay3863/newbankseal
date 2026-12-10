import 'server-only';

import { sendNotification, WebPushError } from 'web-push';
import type { PushPayload } from '@/domain/broadcast';
import { getPushConfig } from '@/lib/env';

/**
 * Browser notifications (Web Push, RFC 8030/8291/8292).
 *
 * `web-push` encrypts the payload with the browser's own keys, so the push service in
 * the middle (Google's, Mozilla's, Apple's) carries it without being able to read it,
 * and signs each request with our VAPID key so it knows the sender.
 */

export interface PushTarget {
  endpoint: string;
  p256dh: string;
  auth: string;
}

/**
 * `gone`: the browser unsubscribed or was reset, and the subscription should be deleted.
 * Anything else that fails is `failed`, and the subscription is kept for next time.
 */
export type PushOutcome = 'sent' | 'gone' | 'failed';

export interface PushSender {
  send(target: PushTarget, payload: PushPayload): Promise<PushOutcome>;
}

let testOverride: PushSender | null = null;

/** The key browsers subscribe with, or null when push is not configured. */
export function getPushPublicKey(): string | null {
  return getPushConfig()?.publicKey ?? null;
}

/**
 * Only the push services browsers actually use. A subscription is sent to us by the
 * browser, so its endpoint is user input: without this, an account could register any
 * URL and have our server post to it — an internal address, say — on every broadcast.
 */
const PUSH_HOSTS = [
  /^fcm\.googleapis\.com$/,
  /^android\.googleapis\.com$/,
  /^updates\.push\.services\.mozilla\.com$/,
  /^[a-z0-9-]+\.push\.apple\.com$/,
  /^[a-z0-9-]+\.notify\.windows\.com$/,
];

export function isAllowedPushEndpoint(endpoint: string): boolean {
  try {
    const url = new URL(endpoint);
    return url.protocol === 'https:' && !url.port && PUSH_HOSTS.some((host) => host.test(url.hostname));
  } catch {
    return false;
  }
}

function webPushSender(): PushSender {
  return {
    async send(target, payload) {
      const config = getPushConfig();
      if (!config) return 'failed';
      if (!isAllowedPushEndpoint(target.endpoint)) return 'gone';
      try {
        await sendNotification(
          { endpoint: target.endpoint, keys: { p256dh: target.p256dh, auth: target.auth } },
          JSON.stringify(payload),
          {
            vapidDetails: config,
            // A day: news that arrives after a phone was off overnight is still news.
            TTL: 24 * 60 * 60,
            urgency: 'normal',
            timeout: 10_000,
          },
        );
        return 'sent';
      } catch (error) {
        if (error instanceof WebPushError && (error.statusCode === 404 || error.statusCode === 410)) return 'gone';
        return 'failed';
      }
    },
  };
}

export function getPushSender(): PushSender {
  return testOverride ?? webPushSender();
}

/** Tests only: send through `sender`; `null` restores the default. */
export function setPushSenderForTests(sender: PushSender | null): void {
  if (process.env.NODE_ENV !== 'test') {
    throw new Error('setPushSenderForTests() may only be called from tests.');
  }
  testOverride = sender;
}
