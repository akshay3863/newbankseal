import { boolean, index, jsonb, pgTable, timestamp, uuid, varchar } from 'drizzle-orm/pg-core';
import type { SavedSearchFilters } from '@/domain/account';
import { alertFrequencyEnum } from './enums';
import { users } from './users';

/**
 * A user's saved searches (05). Saved *listings* are `watchlist_items` (ADR D2).
 *
 * Every read and write is scoped to the session user's id in the repository; there is
 * no query in the codebase that selects saved searches across users except the digest
 * job, which only reads rows whose owner has opted in.
 */
export const savedSearches = pgTable(
  'saved_searches',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    name: varchar('name', { length: 80 }).notNull(),
    /**
     * Validated by `savedSearchFiltersSchema` on every write. Stored as JSON because the
     * filter set grows with the browse page, and a column per filter would need a
     * migration each time it does.
     */
    filters: jsonb('filters').$type<SavedSearchFilters>().notNull(),
    frequency: alertFrequencyEnum('frequency').notNull().default('daily'),
    /** Off by default: new-listing digests are marketing-style mail (05). */
    alertsEnabled: boolean('alerts_enabled').notNull().default(false),
    /** End of the last digest window delivered — the next digest starts here. */
    lastNotifiedAt: timestamp('last_notified_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('saved_searches_user_idx').on(table.userId, table.createdAt),
    index('saved_searches_alerts_idx').on(table.alertsEnabled, table.frequency),
  ],
);

export type SavedSearchRow = typeof savedSearches.$inferSelect;

/**
 * Opt-in alert settings, one row per user (05, 06). A missing row means every flag is
 * off — `DEFAULT_NOTIFICATION_PREFERENCE` — so a user who never visited the settings page
 * receives nothing optional. `users.marketing_opt_in` is deliberately not consulted
 * (ADR D17): a sign-up checkbox is not consent to these specific emails.
 */
export const notificationPreferences = pgTable('notification_preferences', {
  userId: uuid('user_id')
    .primaryKey()
    .references(() => users.id, { onDelete: 'cascade' }),
  auctionReminders: boolean('auction_reminders').notNull().default(false),
  savedSearchDigests: boolean('saved_search_digests').notNull().default(false),
  /** News and offers sent by an admin. Off until turned on, like every optional email. */
  announcements: boolean('announcements').notNull().default(false),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export type NotificationPreferenceRow = typeof notificationPreferences.$inferSelect;
