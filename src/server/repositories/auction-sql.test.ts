import { eq, sql } from 'drizzle-orm';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { auctions, banks, cities, listings } from '@/db/schema';
import { deriveAuctionStatus, selectDisplayAuction } from '@/domain/auction';
import { createTestDb, type TestDb } from '@/test/db';

/**
 * The SQL derivation must agree with the TypeScript one (`auction-sql.ts`). Cards are
 * ranked in SQL and the detail page in TypeScript; if they disagreed, a card would show
 * one auction and the page it links to another.
 */

const holder = vi.hoisted(() => ({ db: undefined as unknown as TestDb }));
vi.mock('@/db/client', () => ({
  get db() {
    return holder.db;
  },
}));

const { auctionStatusSql, displayAuctionJoin } = await import('./auction-sql');
const { findAuctionEvents } = await import('./listing-repository');

const BANK = '10000000-0000-4000-8000-0000000000aa';
const CITY = '20000000-0000-4000-8000-0000000000aa';
const BASE = Date.parse('2026-12-10T00:00:00Z');
const H = 3_600_000;

/** Deterministic PRNG so a failure reproduces. */
function mulberry32(seed: number) {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

beforeAll(async () => {
  holder.db = await createTestDb();
  await holder.db.insert(banks).values({ id: BANK, slug: 'b', name: 'Bank' });
  await holder.db.insert(cities).values({ id: CITY, slug: 'c', name: 'City', state: 'State' });
}, 30_000);

describe('auctionStatusSql', () => {
  // Boundary instants around an IST-day-only auction and a windowed one.
  const cases = [
    { startsAt: '2026-12-10T05:30:00Z', endsAt: null },
    { startsAt: '2026-12-10T05:30:00Z', endsAt: '2026-12-10T09:30:00Z' },
    { startsAt: null, endsAt: null },
    { startsAt: '2026-12-10T05:30:00Z', endsAt: null, cancelledAt: '2026-12-01T00:00:00Z' },
  ];
  const instants = [
    '2026-12-10T05:29:59.999Z',
    '2026-12-10T05:30:00Z',
    '2026-12-10T09:29:59.999Z',
    '2026-12-10T09:30:00Z',
    // 23:59:59.999 and 00:00 in India on the auction day.
    '2026-12-10T18:29:59.999Z',
    '2026-12-10T18:30:00Z',
  ];

  it('matches deriveAuctionStatus at every boundary', async () => {
    for (const schedule of cases) {
      for (const instant of instants) {
        const now = new Date(instant);
        const e = sql.identifier('e');
        const [row] = (
          await holder.db.execute<{ status: string }>(
            sql`select ${auctionStatusSql(now, 'e')} as status from (select ${schedule.startsAt}::timestamptz as starts_at,
                ${schedule.endsAt}::timestamptz as ends_at, ${schedule.cancelledAt ?? null}::timestamptz as cancelled_at) ${e}`,
          )
        ).rows;
        expect({ schedule, instant, status: row?.status }).toEqual({
          schedule,
          instant,
          status: deriveAuctionStatus(schedule, now),
        });
      }
    }
  });
});

describe('displayAuctionJoin', () => {
  it('picks the same event as selectDisplayAuction for 200 random histories', async () => {
    const random = mulberry32(20261210);

    for (let trial = 0; trial < 200; trial += 1) {
      const [listing] = await holder.db
        .insert(listings)
        .values({
          referenceNo: `PARITY-${trial}`,
          slug: `parity-${trial}`,
          title: 'Parity',
          assetType: 'residential',
          status: 'published',
          bankId: BANK,
          cityId: CITY,
        })
        .returning({ id: listings.id });
      if (!listing) throw new Error('insert failed');

      const count = 1 + Math.floor(random() * 4);
      for (let index = 0; index < count; index += 1) {
        // Coarse 6-hour grid so ties on start and creation time actually occur.
        const startsAt = random() < 0.2 ? null : new Date(BASE + Math.floor(random() * 16 - 8) * 6 * H);
        const endsAt = startsAt && random() < 0.5 ? new Date(startsAt.getTime() + (1 + Math.floor(random() * 6)) * H) : null;
        await holder.db.insert(auctions).values({
          listingId: listing.id,
          bankId: BANK,
          reservePricePaise: BigInt(1 + Math.floor(random() * 100)) * 100_000n,
          emdAmountPaise: 0n,
          startsAt,
          endsAt,
          cancelledAt: random() < 0.15 ? new Date(BASE) : null,
          createdAt: new Date(BASE - Math.floor(random() * 3) * 24 * H),
        });
      }

      const now = new Date(BASE + Math.floor(random() * 24 - 12) * 3 * H);
      const events = await findAuctionEvents(listing.id, now);
      const expected = selectDisplayAuction(events);

      const [picked] = (
        await holder.db.execute<{ id: string; status: string }>(
          sql`select da.id, da.status from ${listings} inner join ${displayAuctionJoin(now)} on true where ${eq(listings.id, listing.id)}`,
        )
      ).rows;

      expect({ trial, id: picked?.id, status: picked?.status }).toEqual({
        trial,
        id: expected?.id,
        status: expected?.status,
      });
    }
  }, 60_000);
});
