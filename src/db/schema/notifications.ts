import { index, pgTable, smallint, timestamp, uniqueIndex, uuid, varchar } from 'drizzle-orm/pg-core';
import { emailSuppressionReasonEnum, notificationDeliveryStatusEnum } from './enums';
import { users } from './users';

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
    /** e.g. `auction_reminder`, `saved_search_digest`. Text so a new event needs no migration. */
    eventType: varchar('event_type', { length: 48 }).notNull(),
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
