import 'server-only';

import type { AdminBroadcast, BroadcastAudience } from '@/domain/admin/notification';
import { validationFailed } from '@/lib/errors';
import { getPushConfig } from '@/lib/env';
import type { BroadcastInput } from '@/lib/validation/admin-notification';
import { requirePermission } from '@/server/auth/rbac';
import type { SessionContext } from '@/server/auth/session';
import { sendEmail } from '@/server/email';
import { broadcastEmail, type BroadcastContent } from '@/server/email/broadcast-email';
import { broadcastPushPayload } from '@/server/jobs/broadcasts';
import { getPushSender } from '@/server/push';
import * as repo from '@/server/repositories/broadcast-repository';
import { findFileInfo } from '@/server/repositories/content-repository';
import { auditAdmin, type AdminContext } from './shared';

/**
 * `/admin/notifications`: write one message and send it to many people, by email, browser
 * notification or both. Sending itself is `processBroadcasts` (`jobs/broadcasts.ts`).
 */

type Session = SessionContext | null;

const contentOf = (input: BroadcastInput): BroadcastContent => ({
  kind: input.kind,
  title: input.title,
  body: input.body,
  imageUrl: input.imageUrl,
  links: input.links,
});

/**
 * The picture must be a public upload that exists. The form only offers uploads, but the
 * API takes any id, and a private one — a CV — must never be put in front of every user.
 */
async function checkImage(imageUrl: string | null): Promise<void> {
  if (!imageUrl) return;
  const info = await findFileInfo(imageUrl.slice('/files/'.length));
  if (!info || info.isPrivate || !info.contentType.startsWith('image/')) {
    throw validationFailed({ imageUrl: ['Upload the image again'] });
  }
}

function checkPush(input: BroadcastInput): void {
  if (input.push && !getPushConfig()) {
    throw validationFailed({ push: ['Browser notifications are not set up on this server (VAPID keys).'] });
  }
}

export async function getBroadcastAudience(session: Session): Promise<BroadcastAudience & { pushConfigured: boolean }> {
  requirePermission(session, 'notification:send');
  return { ...(await repo.countAudience()), pushConfigured: getPushConfig() !== null };
}

export async function listBroadcasts(session: Session): Promise<AdminBroadcast[]> {
  requirePermission(session, 'notification:read_any');
  return repo.listBroadcasts(20);
}

/** Saves the broadcast for sending. The caller starts `processBroadcasts` once it has responded. */
export async function createBroadcast(session: Session, input: BroadcastInput, context: AdminContext): Promise<{ id: string }> {
  requirePermission(session, 'notification:send');
  checkPush(input);
  await checkImage(input.imageUrl);

  const id = await repo.insertBroadcast({
    kind: input.kind,
    title: input.title,
    body: input.body,
    imageUrl: input.imageUrl,
    links: input.links,
    sendEmail: input.email,
    sendPush: input.push,
    createdBy: session.user.id,
  });
  await auditAdmin(session, 'notification.broadcast', { type: 'broadcast', id }, context, {
    kind: input.kind,
    email: input.email,
    push: input.push,
  });
  return { id };
}

export interface TestResult {
  email: 'sent' | 'blocked' | 'off';
  /** Browsers of the admin's own that were sent the notification. */
  browsers: number;
}

/**
 * Sends the draft to the admin alone, whatever their own settings, so they can see it in
 * a real inbox and a real notification before everyone else does. Nothing is recorded.
 */
export async function sendBroadcastTest(session: Session, input: BroadcastInput): Promise<TestResult> {
  requirePermission(session, 'notification:send');
  checkPush(input);
  await checkImage(input.imageUrl);
  const content = contentOf(input);
  const me = { userId: session.user.id, email: session.user.email, fullName: session.user.fullName };

  let email: TestResult['email'] = 'off';
  if (input.email) {
    const result = await sendEmail({ ...(await broadcastEmail(me, content)), subject: `[Test] ${input.title}` });
    email = result ? 'sent' : 'blocked';
  }

  let browsers = 0;
  if (input.push) {
    const sender = getPushSender();
    const payload = broadcastPushPayload(content, 'broadcast-test');
    for (const target of await repo.findPushTargets([session.user.id])) {
      const outcome = await sender.send(target, payload);
      if (outcome === 'gone') await repo.deletePushSubscriptionById(target.id);
      if (outcome === 'sent') browsers += 1;
    }
  }
  return { email, browsers };
}

/** The email as the admin would receive it, for the preview beside the form. */
export async function previewBroadcast(session: Session, input: BroadcastInput): Promise<{ subject: string; html: string }> {
  requirePermission(session, 'notification:send');
  const me = { userId: session.user.id, email: session.user.email, fullName: session.user.fullName };
  const message = await broadcastEmail(me, contentOf(input));
  return { subject: message.subject, html: message.html };
}

/** Only checks the caller may; the route then runs the sender after responding. */
export function authorizeResume(session: Session): void {
  requirePermission(session, 'notification:send');
}
