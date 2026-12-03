import 'server-only';

import { sql, type SQL } from 'drizzle-orm';
import { listings } from '@/db/schema';
import type { AuctionStatus } from '@/domain/auction';

/**
 * SQL twins of `deriveAuctionStatus` and `selectDisplayAuction` (`@/domain/auction`).
 *
 * Browse filters, price sorting and paging have to run in the database — fetching every
 * event to pick one in JavaScript would make page 40 cost as much as the whole table. So
 * the derivation is written twice, once per side, and `auction-sql.test.ts` runs both over
 * the same events at the same instants so the two cannot drift apart unnoticed.
 *
 * `now` is a bound parameter rather than `now()`: it keeps a single request consistent
 * across its queries, and it is what makes the boundaries testable.
 */

/** IST is UTC+05:30 all year, so `at time zone` needs no DST handling. */
const IST = sql.raw(`'Asia/Kolkata'`);

function at(now: Date): SQL {
  return sql`${now.toISOString()}::timestamptz`;
}

/**
 * Status of the `auctions` row aliased `e`, at `now`. Mirrors `deriveAuctionStatus`:
 * cancelled wins; no start, or a start in the future, is UPCOMING; a start without an end
 * is live until the end of that day in India; otherwise LIVE until `ends_at`, then ENDED.
 */
export function auctionStatusSql(now: Date, alias = 'e'): SQL<AuctionStatus> {
  const e = sql.identifier(alias);
  return sql<AuctionStatus>`case
    when ${e}.cancelled_at is not null then 'CANCELLED'
    when ${e}.starts_at is null or ${at(now)} < ${e}.starts_at then 'UPCOMING'
    when ${at(now)} < coalesce(
      ${e}.ends_at,
      (date_trunc('day', ${e}.starts_at at time zone ${IST}) + interval '1 day') at time zone ${IST}
    ) then 'LIVE'
    else 'ENDED'
  end`;
}

/** Alias of the lateral subquery. Every column reference below goes through it. */
export const DA = 'da';

/**
 * `join lateral` selecting one row per listing: its display auction.
 *
 * Ordering mirrors `selectDisplayAuction`, given events in `created_at` order:
 *   0  LIVE, earliest start first
 *   1  UPCOMING with a date, soonest first
 *   2  UPCOMING without a date, first created
 *   3  ENDED or CANCELLED, latest start first (undated last)
 *
 * Public reads join it with `innerJoin(displayAuctionJoin(now), sql\`true\`)`. Inner on
 * purpose: a listing with no auction event has nothing to show a buyer, and publishing one
 * requires an event carrying the bank's notice (ADR D9), so a public listing always has
 * one. The admin table left-joins it, because a fresh draft has no event yet.
 */
export function displayAuctionJoin(now: Date): SQL {
  return sql`lateral (
    select ranked.* from (
      select e.id, e.bank_id, e.reserve_price_paise, e.emd_amount_paise, e.bid_increment_paise,
             e.starts_at, e.ends_at, e.emd_deadline_at, e.is_reauction, e.created_at, e.notice_url,
             ${auctionStatusSql(now, 'e')} as status
      from auctions e
      where e.listing_id = ${listings.id}
    ) ranked
    order by
      case ranked.status
        when 'LIVE' then 0
        when 'UPCOMING' then case when ranked.starts_at is null then 2 else 1 end
        else 3
      end,
      case when ranked.status in ('LIVE', 'UPCOMING') then ranked.starts_at end asc nulls last,
      ranked.starts_at desc nulls last,
      ranked.created_at asc,
      ranked.id asc
    limit 1
  ) as ${sql.identifier(DA)}`;
}

const da = (column: string) => sql`${sql.identifier(DA)}.${sql.identifier(column)}`;

const toBigInt = (value: unknown) => BigInt(value as string | number | bigint);
const toDate = (value: unknown) => (value instanceof Date ? value : new Date(value as string));

/** Columns of the display auction, typed and decoded the same on every driver. */
export const displayAuction = {
  id: sql<string>`${da('id')}`,
  status: sql<AuctionStatus>`${da('status')}`,
  reservePricePaise: sql<bigint>`${da('reserve_price_paise')}`.mapWith(toBigInt),
  emdAmountPaise: sql<bigint>`${da('emd_amount_paise')}`.mapWith(toBigInt),
  startsAt: sql<Date | null>`${da('starts_at')}`.mapWith(toDate),
  isReauction: sql<boolean>`${da('is_reauction')}`.mapWith(Boolean),
  /**
   * The reserve of the event recorded before the display event — what the price-drop
   * badge compares against. Falls back to `listings.previous_reserve_price_paise`, the
   * only record of a revision that happened before auction history existed (0004).
   */
  previousReservePricePaise: sql<bigint | null>`coalesce(
    (select p.reserve_price_paise from auctions p
     where p.listing_id = ${listings.id} and p.id <> ${da('id')} and p.created_at < ${da('created_at')}
     order by p.created_at desc limit 1),
    ${listings.previousReservePricePaise}
  )`.mapWith(toBigInt),
} as const;

/** Raw column of the display auction, for WHERE and ORDER BY clauses. */
export function displayAuctionColumn(
  column: 'id' | 'status' | 'reserve_price_paise' | 'starts_at' | 'emd_deadline_at' | 'notice_url',
): SQL {
  return da(column);
}
