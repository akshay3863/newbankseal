import 'server-only';

import { validationFailed } from '@/lib/errors';
import type { PushSubscriptionInput } from '@/lib/validation/account';
import { requirePermission } from '@/server/auth/rbac';
import type { SessionContext } from '@/server/auth/session';
import { getPushPublicKey, isAllowedPushEndpoint } from '@/server/push';
import * as repo from '@/server/repositories/broadcast-repository';

/** The caller's own browsers, and nobody else's (05: `notification_pref:manage`). */

type Session = SessionContext | null;

/** Ten is several phones and laptops; more is a script, and every one is posted to on each broadcast. */
const MAX_BROWSERS = 10;

export async function subscribeToPush(session: Session, input: PushSubscriptionInput): Promise<void> {
  requirePermission(session, 'notification_pref:manage');
  if (!getPushPublicKey()) throw validationFailed({ endpoint: ['Browser notifications are not available.'] });
  if (!isAllowedPushEndpoint(input.endpoint)) throw validationFailed({ endpoint: ['This browser is not supported.'] });
  if ((await repo.countPushSubscriptions(session.user.id)) >= MAX_BROWSERS) {
    throw validationFailed({ endpoint: ['Turn notifications off on a browser you no longer use first.'] });
  }
  await repo.upsertPushSubscription(session.user.id, input);
}

export async function unsubscribeFromPush(session: Session, endpoint: string): Promise<void> {
  requirePermission(session, 'notification_pref:manage');
  await repo.deletePushSubscription(session.user.id, endpoint);
}
