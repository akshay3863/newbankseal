import { sql } from 'drizzle-orm';
import { bigint, boolean, check, index, pgTable, timestamp, uuid, varchar } from 'drizzle-orm/pg-core';
import { banks } from './catalog';
import { listings } from './listings';
import { users } from './users';

/**
 * One auction event on a listing (ADR D8, 02 data model).
 *
 * A re-auction is a new row, never an edit of the old one, so the history a buyer sees —
 * and the price-drop badge computed from it — reflects what each bank notice actually
 * said. The write service only ever inserts events and amends the current one; it never
 * rewrites an event whose auction has already started.
 *
 * Only cancellation is stored. UPCOMING, LIVE and ENDED are derived from `starts_at` and
 * `ends_at` at read time (`deriveAuctionStatus`, and `auctionStatusSql` for queries), so a
 * missed job can never leave a finished auction showing as live.
 *
 * Money is `bigint` paise, as everywhere else.
 */
export const auctions = pgTable(
  'auctions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    listingId: uuid('listing_id')
      .notNull()
      .references(() => listings.id, { onDelete: 'cascade' }),
    /**
     * The lender running this event. Usually the listing's bank, but stored per event:
     * when an account is assigned to another lender, the next notice comes from them.
     */
    bankId: uuid('bank_id')
      .notNull()
      .references(() => banks.id, { onDelete: 'restrict' }),

    reservePricePaise: bigint('reserve_price_paise', { mode: 'bigint' }).notNull(),
    emdAmountPaise: bigint('emd_amount_paise', { mode: 'bigint' }).notNull(),
    bidIncrementPaise: bigint('bid_increment_paise', { mode: 'bigint' }),

    /** Null while the bank has not published a date — shown as "date to be announced". */
    startsAt: timestamp('starts_at', { withTimezone: true }),
    endsAt: timestamp('ends_at', { withTimezone: true }),
    emdDeadlineAt: timestamp('emd_deadline_at', { withTimezone: true }),

    /** The only stored state. Set when the bank calls the event off. */
    cancelledAt: timestamp('cancelled_at', { withTimezone: true }),
    /** True when an earlier event on the same listing ended without a sale. */
    isReauction: boolean('is_reauction').notNull().default(false),

    // --- Provenance (ADR D9) — public on every published listing -----------------------
    /** The bank's own notice. Publishing is refused without one. */
    noticeUrl: varchar('notice_url', { length: 500 }),
    /** Notice or reference number exactly as the bank prints it. */
    sourceReference: varchar('source_reference', { length: 120 }),
    /** When an admin last checked this event against the notice. */
    lastVerifiedAt: timestamp('last_verified_at', { withTimezone: true }),
    /**
     * Contact details exactly as the notice prints them. Already public by the bank's own
     * act, unlike the auction desk's direct line on `banks`, which stays gated.
     */
    publicContact: varchar('public_contact', { length: 300 }),

    createdById: uuid('created_by_id').references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    // The per-listing lookup behind every card and detail read.
    index('auctions_listing_starts_idx').on(table.listingId, table.startsAt),
    // Reminder job: auctions starting in the next day.
    index('auctions_starts_at_idx').on(table.startsAt),
    index('auctions_bank_idx').on(table.bankId),
    check('auctions_reserve_price_positive', sql`${table.reservePricePaise} > 0`),
    check('auctions_emd_non_negative', sql`${table.emdAmountPaise} >= 0`),
    check('auctions_bid_increment_positive', sql`${table.bidIncrementPaise} is null or ${table.bidIncrementPaise} > 0`),
    check(
      'auctions_window_ordered',
      sql`${table.endsAt} is null or ${table.startsAt} is null or ${table.endsAt} > ${table.startsAt}`,
    ),
    // Rendered as a link on a public page: never `javascript:` or plain http.
    check('auctions_notice_url_https', sql`${table.noticeUrl} is null or ${table.noticeUrl} like 'https://%'`),
  ],
);

export type Auction = typeof auctions.$inferSelect;
export type NewAuction = typeof auctions.$inferInsert;
