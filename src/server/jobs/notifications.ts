import 'server-only';

import { logger } from '@/lib/logger';
import { sendEmail, type EmailMessage } from '@/server/email';
import { auctionReminderEmail, savedSearchDigestEmail } from '@/server/email/notification-emails';
import { searchListings } from '@/server/repositories/listing-repository';
import * as repo from '@/server/repositories/notification-repository';

/**
 * The scheduled emails (06). Both jobs can be run at any time, twice, or twice at once:
 * `claimDelivery` lets each email through once.
 *
 * Mail is sent one at a time, which keeps well inside SES's rate, and a run stops when the
 * provider keeps failing, when the day's limit is reached, or when the function is nearly
 * out of time. Whatever is left is picked up by the next run.
 */
const HOUR = 60 * 60_000;
const DAY = 24 * HOUR;
/**
 * An upper bound on mistakes, not a target. Raise it with the SES quota. Shared with
 * admin broadcasts (`broadcasts.ts`): it is one quota.
 */
export const MAX_PER_DAY = 5_000;
const MAX_PER_RUN = 1_000;
const TIME_BUDGET_MS = 50_000;
const FAILURES_BEFORE_STOPPING = 3;

const MAX_ATTEMPTS = 5;
/** 15 minutes, then 1, 4 and 16 hours. */
const retryDelay = (attempts: number) => 15 * 60_000 * 4 ** (attempts - 1);

/** A day's cron may run a few minutes early; don't make it wait another day. */
const SLACK = HOUR;
/** Covers every auction the day after a morning run, whatever time it starts. */
const REMINDER_WINDOW = 36 * HOUR;
const DIGEST_LENGTH = 10;

type Outcome = 'sent' | 'suppressed' | 'failed' | 'skipped';
export type JobResult = Record<Outcome, number>;

async function deliver(key: repo.DeliveryKey, message: EmailMessage, now: Date): Promise<Outcome> {
  const claim = await repo.claimDelivery(key, now);
  if (!claim) return 'skipped';

  try {
    const result = await sendEmail(message);
    if (!result) {
      await repo.finishDelivery(claim.id, { status: 'suppressed' });
      return 'suppressed';
    }
    await repo.finishDelivery(claim.id, { status: 'sent', providerMessageId: result.messageId, sentAt: now });
    return 'sent';
  } catch (error) {
    // The kind of error only: a provider's message can repeat the address and the content.
    const reason = error instanceof Error ? error.name : 'Unknown';
    const retry = claim.attempts < MAX_ATTEMPTS ? new Date(now.getTime() + retryDelay(claim.attempts)) : null;
    await repo.finishDelivery(claim.id, { status: 'failed', lastError: reason.slice(0, 100), nextAttemptAt: retry });
    logger.error('notifications.send_failed', { eventType: key.eventType, reason, attempts: claim.attempts });
    return 'failed';
  }
}

async function run<T>(items: readonly T[], now: Date, send: (item: T) => Promise<Outcome>): Promise<JobResult> {
  const result: JobResult = { sent: 0, suppressed: 0, failed: 0, skipped: 0 };
  const allowance = MAX_PER_DAY - (await repo.countSentSince(new Date(now.getTime() - DAY)));
  const deadline = Date.now() + TIME_BUDGET_MS;
  let failuresInARow = 0;

  for (const [index, item] of items.entries()) {
    if (result.sent >= allowance || failuresInARow >= FAILURES_BEFORE_STOPPING || Date.now() > deadline) {
      logger.warn('notifications.stopped_early', { ...result, left: items.length - index });
      break;
    }
    const outcome = await send(item);
    result[outcome] += 1;
    failuresInARow = outcome === 'failed' ? failuresInARow + 1 : 0;
  }
  return result;
}

/** The day before: saved properties whose auction is about to start, for people who asked. */
export async function sendAuctionReminders(now = new Date()): Promise<JobResult> {
  const candidates = await repo.findReminderCandidates(now, new Date(now.getTime() + REMINDER_WINDOW), MAX_PER_RUN);
  return run(candidates, now, async (candidate) =>
    deliver(
      {
        userId: candidate.userId,
        eventType: 'auction_reminder',
        idempotencyKey: `auction_reminder:${candidate.userId}:${candidate.auctionId}`,
      },
      await auctionReminderEmail(candidate, candidate, now),
      now,
    ),
  );
}

/** Listings published since each search's last email. Nothing new means no email. */
export async function sendSavedSearchDigests(now = new Date()): Promise<JobResult> {
  const searches = await repo.findDueSearches(
    new Date(now.getTime() - DAY + SLACK),
    new Date(now.getTime() - 7 * DAY + SLACK),
    MAX_PER_RUN,
  );

  return run(searches, now, async (search) => {
    const { auctionWithinDays, ...filters } = search.filters;
    const matches = await searchListings(
      {
        ...filters,
        publishedAfter: search.since,
        startsBefore: auctionWithinDays ? new Date(now.getTime() + auctionWithinDays * DAY) : undefined,
        perPage: DIGEST_LENGTH,
      },
      now,
    );
    if (matches.total === 0) {
      await repo.markSearchNotified(search.id, now);
      return 'skipped';
    }

    const idempotencyKey = `saved_search_digest:${search.id}:${search.since.toISOString()}`;
    const outcome = await deliver(
      { userId: search.userId, eventType: 'saved_search_digest', idempotencyKey },
      await savedSearchDigestEmail(search, search, matches.items, matches.total),
      now,
    );

    // Move the window on once this email is settled, including by a run that stopped right
    // after sending it. A failed one keeps its window, so the retry covers the same listings.
    const status = outcome === 'skipped' ? await repo.findDeliveryStatus(idempotencyKey) : outcome;
    if (status === 'sent' || status === 'suppressed') await repo.markSearchNotified(search.id, now);
    return outcome;
  });
}
