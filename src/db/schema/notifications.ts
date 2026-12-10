import { boolean, index, jsonb, pgTable, smallint, timestamp, uniqueIndex, uuid, varchar } from 'drizzle-orm/pg-core';
import type { BroadcastLink } from '@/domain/broadcast';
import {
  broadcastKindEnum,
  broadcastStatusEnum,
  emailSuppressionReasonEnum,
  notificationDeliveryStatusEnum,
} from './enums';
import { users } from './users';

/**
 * A message an admin sent to many people at once, by email, browser notification or both.
 *
 * Sending is resumable: recipients are visited in `users.id` order and `cursor_user_id` is
 * the last one dealt with, so a run that stops — out of time, or at the day's email limit —
 * leaves the rest to the next. Each recipient still gets a `notification_deliveries` row per
 * channel, keyed by broadcast and user, so two runs that overlap cannot send twice.
 */
export const broadcasts = pgTable(
  'broadcasts',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    kind: broadcastKindEnum('kind').notNull(),
    title: varchar('title', { length: 120 }).notNull(),
    body: varchar('body', { length: 1000 }).notNull(),
    /** `/files/<id>`; null shows the brand logo. */
    imageUrl: varchar('image_url', { length: 500 }),
    links: jsonb('links').$type<BroadcastLink[]>().notNull().default([]),
    sendEmail: boolean('send_email').notNull(),
    sendPush: boolean('send_push').notNull(),
    status: broadcastStatusEnum('status').notNull().default('sending'),
    cursorUserId: uuid('cursor_user_id'),
    createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    completedAt: timestamp('completed_at', { withTimezone: true }),
  },
  (table) => [index('broadcasts_status_created_idx').on(table.status, table.createdAt)],
);

export type BroadcastRow = typeof broadcasts.$inferSelect;

/**
 * A browser that agreed to show our notifications. The endpoint is the push service's
 * address for that one browser profile; the keys encrypt what we send so the push service
 * cannot read it. A push service answering 404 or 410 means the browser has gone, and the
 * row is deleted then.
 */
export const pushSubscriptions = pgTable(
  'push_subscriptions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    endpoint: varchar('endpoint', { length: 1000 }).notNull(),
    p256dh: varchar('p256dh', { length: 200 }).notNull(),
    auth: varchar('auth', { length: 100 }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex('push_subscriptions_endpoint').on(table.endpoint), index('push_subscriptions_user_idx').on(table.userId)],
);

/**
 * One row per email the system intends to send (06).
 *
 * The row is written *before* the provider is called, keyed by `idempotency_key` —
 * `(user, event, auction-or-digest-window)` — so a second run of the same job, or two
 * overlapping runs, collide on the unique index instead of emailing someone twice.
 *
 * `last_error` is a short, redacted reason. Provider responses can echo the recipient
 * address and message content; the jobs workstream must not store them raw.
 */
export const notificationDeliveries = pgTable(
  'notification_deliveries',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    /**
     * e.g. `auction_reminder`, `saved_search_digest`, `broadcast_email`, `broadcast_push`.
     * Text so a new event needs no migration.
     */
    eventType: varchar('event_type', { length: 48 }).notNull(),
    /** Set on a broadcast's rows, so its totals can be counted. */
    broadcastId: uuid('broadcast_id').references(() => broadcasts.id, { onDelete: 'set null' }),
    idempotencyKey: varchar('idempotency_key', { length: 200 }).notNull(),
    status: notificationDeliveryStatusEnum('status').notNull().default('pending'),
    providerMessageId: varchar('provider_message_id', { length: 200 }),
    attempts: smallint('attempts').notNull().default(0),
    lastError: varchar('last_error', { length: 500 }),
    /** When a failed send may be retried. Null once sent or given up on. */
    nextAttemptAt: timestamp('next_attempt_at', { withTimezone: true }),
    sentAt: timestamp('sent_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('notification_deliveries_idempotency_key').on(table.idempotencyKey),
    index('notification_deliveries_retry_idx').on(table.status, table.nextAttemptAt),
    index('notification_deliveries_user_created_idx').on(table.userId, table.createdAt.desc()),
    index('notification_deliveries_broadcast_idx').on(table.broadcastId),
  ],
);

export type NotificationDelivery = typeof notificationDeliveries.$inferSelect;

/**
 * Addresses no optional or transactional mail may be sent to (06): hard bounces and
 * complaints reported by SES, plus manual entries. Keyed on the normalised address so it
 * also covers an account that is deleted and re-created with the same email.
 */
export const emailSuppressions = pgTable('email_suppressions', {
  emailNormalized: varchar('email_normalized', { length: 320 }).primaryKey(),
  reason: emailSuppressionReasonEnum('reason').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});
