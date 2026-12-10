import 'server-only';

import type { PushPayload } from '@/domain/broadcast';
import { logger } from '@/lib/logger';
import type { BroadcastRow } from '@/db/schema';
import { sendEmail } from '@/server/email';
import { absoluteUrl, BRAND_ICON_PATH, broadcastEmail, type BroadcastContent } from '@/server/email/broadcast-email';
import { getPushSender } from '@/server/push';
import * as broadcastsRepo from '@/server/repositories/broadcast-repository';
import * as repo from '@/server/repositories/notification-repository';
import { MAX_PER_DAY } from './notifications';

/**
 * Sends admin broadcasts. Started by the admin's request as soon as the broadcast is saved,
 * and again by the daily job and the admin's "Continue sending" button for any that a run
 * left unfinished.
 *
 * Safe to run at any time, twice, or twice at once: each recipient's email and push are
 * claimed through `notification_deliveries` before they are sent, exactly as the reminder
 * job does, and the broadcast's cursor only moves forward.
 */

const TIME_BUDGET_MS = 50_000;
const BATCH = 100;
const FAILURES_BEFORE_STOPPING = 3;
/** A broadcast email that failed is tried again by a later run, this many times in all. */
const MAX_ATTEMPTS = 3;
const DAY = 24 * 60 * 60_000;

export interface BroadcastRunResult {
  emailsSent: number;
  pushesSent: number;
  finished: number;
  stoppedBy: 'done' | 'time' | 'daily_limit' | 'failures';
}

/** What a browser shows. Short: push services refuse payloads over about 4 KB. */
export function broadcastPushPayload(content: BroadcastContent, tag: string): PushPayload {
  const body = content.body.replace(/\s+/g, ' ').trim();
  const [link] = content.links;
  return {
    title: content.title,
    body: body.length > 240 ? `${body.slice(0, 239)}…` : body,
    icon: absoluteUrl(BRAND_ICON_PATH),
    ...(content.imageUrl ? { image: absoluteUrl(content.imageUrl) } : {}),
    url: absoluteUrl(link?.url ?? '/'),
    tag,
  };
}

const contentOf = (row: BroadcastRow): BroadcastContent => ({
  kind: row.kind,
  title: row.title,
  body: row.body,
  imageUrl: row.imageUrl,
  links: row.links,
});

type Outcome = 'sent' | 'suppressed' | 'failed' | 'skipped';

async function deliverEmail(row: BroadcastRow, person: broadcastsRepo.BroadcastRecipient, now: Date): Promise<Outcome> {
  const claim = await repo.claimDelivery(
    {
      userId: person.userId,
      eventType: 'broadcast_email',
      idempotencyKey: `broadcast_email:${row.id}:${person.userId}`,
      broadcastId: row.id,
    },
    now,
  );
  if (!claim) return 'skipped';

  try {
    const result = await sendEmail(await broadcastEmail(person, contentOf(row)));
    if (!result) {
      await repo.finishDelivery(claim.id, { status: 'suppressed' });
      return 'suppressed';
    }
    await repo.finishDelivery(claim.id, { status: 'sent', providerMessageId: result.messageId, sentAt: now });
    return 'sent';
  } catch (error) {
    // The kind of error only: a provider's message can repeat the address and the content.
    const reason = error instanceof Error ? error.name : 'Unknown';
    await repo.finishDelivery(claim.id, {
      status: 'failed',
      lastError: reason.slice(0, 100),
      // Due at once: the run that stopped on these failures leaves its cursor before them.
      nextAttemptAt: claim.attempts < MAX_ATTEMPTS ? now : null,
    });
    logger.error('broadcast.email_failed', { broadcastId: row.id, reason, attempts: claim.attempts });
    return 'failed';
  }
}

/** Every browser the person has. One that is gone is forgotten. */
async function deliverPush(
  row: BroadcastRow,
  userId: string,
  targets: readonly broadcastsRepo.StoredPushTarget[],
  now: Date,
): Promise<Outcome> {
  if (targets.length === 0) return 'skipped';
  const claim = await repo.claimDelivery(
    { userId, eventType: 'broadcast_push', idempotencyKey: `broadcast_push:${row.id}:${userId}`, broadcastId: row.id },
    now,
  );
  if (!claim) return 'skipped';

  const payload = broadcastPushPayload(contentOf(row), `broadcast-${row.id}`);
  const sender = getPushSender();
  const outcomes = await Promise.all(
    targets.map(async (target) => {
      const outcome = await sender.send(target, payload);
      if (outcome === 'gone') await broadcastsRepo.deletePushSubscriptionById(target.id);
      return outcome;
    }),
  );

  if (outcomes.includes('sent')) {
    await repo.finishDelivery(claim.id, { status: 'sent', sentAt: now });
    return 'sent';
  }
  const gone = outcomes.every((outcome) => outcome === 'gone');
  await repo.finishDelivery(claim.id, { status: 'failed', lastError: gone ? 'NoBrowser' : 'PushFailed', nextAttemptAt: null });
  return 'failed';
}

export async function processBroadcasts(now = new Date()): Promise<BroadcastRunResult> {
  const result: BroadcastRunResult = { emailsSent: 0, pushesSent: 0, finished: 0, stoppedBy: 'done' };
  const deadline = Date.now() + TIME_BUDGET_MS;
  let allowance = MAX_PER_DAY - (await repo.countSentSince(new Date(now.getTime() - DAY)));

  for (const row of await broadcastsRepo.findSendingBroadcasts(10)) {
    let position = row.cursorUserId;

    for (;;) {
      const people = await broadcastsRepo.findBroadcastRecipients(row, position, BATCH);
      if (people.length === 0) {
        await broadcastsRepo.finishBroadcast(row.id, now);
        result.finished += 1;
        logger.info('broadcast.finished', { broadcastId: row.id });
        break;
      }

      const devices = row.sendPush ? await broadcastsRepo.findPushTargets(people.map((person) => person.userId)) : [];
      // The last person whose turn is fully over. A run of email failures is left in front
      // of the cursor, so the next run tries those people again.
      let safe: string | null = null;
      let failuresInARow = 0;

      for (const person of people) {
        const stop: BroadcastRunResult['stoppedBy'] | null =
          Date.now() > deadline
            ? 'time'
            : person.wantsEmail && allowance <= 0
              ? 'daily_limit'
              : failuresInARow >= FAILURES_BEFORE_STOPPING
                ? 'failures'
                : null;
        if (stop) {
          if (safe) await broadcastsRepo.advanceBroadcast(row.id, safe);
          logger.warn('broadcast.stopped_early', { broadcastId: row.id, reason: stop, ...result });
          return { ...result, stoppedBy: stop };
        }

        if (person.wantsEmail) {
          const outcome = await deliverEmail(row, person, now);
          if (outcome === 'sent') {
            result.emailsSent += 1;
            allowance -= 1;
          }
          failuresInARow = outcome === 'failed' ? failuresInARow + 1 : 0;
        }
        if (row.sendPush) {
          const mine = devices.filter((device) => device.userId === person.userId);
          if ((await deliverPush(row, person.userId, mine, now)) === 'sent') result.pushesSent += 1;
        }
        if (failuresInARow === 0) safe = person.userId;
        position = person.userId;
      }

      if (safe) await broadcastsRepo.advanceBroadcast(row.id, safe);
    }
  }
  return result;
}
