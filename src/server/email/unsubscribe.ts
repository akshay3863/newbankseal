import 'server-only';

import { getServerEnv } from '@/lib/env';
import { hmacSign, hmacVerify } from '@/server/security/crypto';

/** The opt-in emails, by the preference that turns each off. */
export type OptInEmail = 'auctionReminders' | 'savedSearchDigests' | 'announcements';

const KINDS: readonly string[] = ['auctionReminders', 'savedSearchDigests', 'announcements'] satisfies OptInEmail[];
const payload = (userId: string, kind: string) => `unsubscribe:${userId}:${kind}`;

/**
 * Links that stop one kind of email without signing in. Signed rather than stored, and with
 * no expiry: an unsubscribe link has to work however old the email is. All it can do is
 * turn that one preference off.
 */
export async function unsubscribeLinks(userId: string, kind: OptInEmail): Promise<{ page: string; oneClick: string }> {
  const { APP_URL, SESSION_SECRET } = getServerEnv();
  const token = `${userId}.${kind}.${await hmacSign(SESSION_SECRET, payload(userId, kind))}`;
  const link = (path: string) => {
    const url = new URL(path, APP_URL);
    url.searchParams.set('token', token);
    return url.toString();
  };
  // Mail providers POST to the second with no Origin header, which only webhooks may do.
  return { page: link('/unsubscribe'), oneClick: link('/api/webhooks/unsubscribe') };
}

export async function readUnsubscribeToken(token: string | null | undefined): Promise<{ userId: string; kind: OptInEmail } | null> {
  const [userId, kind, signature] = token?.split('.') ?? [];
  if (!userId || !kind || !signature || !KINDS.includes(kind)) return null;
  const valid = await hmacVerify(getServerEnv().SESSION_SECRET, payload(userId, kind), signature);
  return valid ? { userId, kind: kind as OptInEmail } : null;
}
