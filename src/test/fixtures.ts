import { auctions, banks, categories, cities, listingImages, listings, users } from '@/db/schema';
import type { TestDb } from './db';

/**
 * Test fixtures (ADR §6), inserted into a PGlite database from `createTestDb()`.
 *
 * The clock is fixed: every derived status below is relative to `NOW`, and every
 * repository call in a test passes it. Times are UTC; 06:00Z is 11:30 in India.
 */
export const NOW = new Date('2026-12-10T06:00:00Z');

const hours = (n: number) => new Date(NOW.getTime() + n * 3_600_000);
const days = (n: number) => hours(n * 24);

export const IDS = {
  bankSbi: '10000000-0000-4000-8000-000000000001',
  bankHdfc: '10000000-0000-4000-8000-000000000002',
  cityPune: '20000000-0000-4000-8000-000000000001',
  cityChennai: '20000000-0000-4000-8000-000000000002',
  categoryFlat: '30000000-0000-4000-8000-000000000001',
  userA: '40000000-0000-4000-8000-000000000001',
  userB: '40000000-0000-4000-8000-000000000002',
} as const;

const NOTICE = 'https://example.com/demo-notice/';

interface ListingSeed {
  slug: string;
  status?: 'draft' | 'published' | 'closed' | 'cancelled';
  cityId?: string;
  bankId?: string;
  title?: string;
  isFeatured?: boolean;
  publishedDaysAgo?: number;
  deleted?: boolean;
  events: Array<{
    reserveInr: number;
    startsAt: Date | null;
    endsAt?: Date | null;
    cancelled?: boolean;
    createdDaysAgo?: number;
  }>;
}

/**
 * The fixture set, by slug:
 *
 * - one listing in every status, plus a soft-deleted published one
 * - `three-events` — ended, cancelled and upcoming events: displays the upcoming one
 * - `undated` — the bank has not published a date yet
 * - `reauction` — an ended event at ₹50L then an upcoming one at ₹40L (a 20% drop)
 * - `price-raised` — ₹30L then ₹35L: a revision upward, which is not a drop
 * - `live-now`, `ended-only` — for the auction-status filter
 * - `price-low` / `price-high` — reserves exactly on the filter boundaries
 * - one listing in Chennai, Tamil Nadu, for the state filter
 */
export const LISTINGS: ListingSeed[] = [
  { slug: 'status-draft', status: 'draft', events: [{ reserveInr: 3_000_000, startsAt: days(5) }] },
  { slug: 'status-closed', status: 'closed', events: [{ reserveInr: 3_000_000, startsAt: days(-30) }] },
  { slug: 'status-cancelled', status: 'cancelled', events: [{ reserveInr: 3_000_000, startsAt: days(5), cancelled: true }] },
  { slug: 'deleted-published', deleted: true, events: [{ reserveInr: 3_000_000, startsAt: days(5) }] },
  {
    slug: 'three-events',
    isFeatured: true,
    events: [
      { reserveInr: 6_000_000, startsAt: days(-40), createdDaysAgo: 60 },
      { reserveInr: 5_500_000, startsAt: days(-10), cancelled: true, createdDaysAgo: 20 },
      { reserveInr: 5_000_000, startsAt: days(12), createdDaysAgo: 5 },
    ],
  },
  { slug: 'undated', events: [{ reserveInr: 2_500_000, startsAt: null }] },
  {
    slug: 'reauction',
    events: [
      { reserveInr: 5_000_000, startsAt: days(-20), createdDaysAgo: 30 },
      { reserveInr: 4_000_000, startsAt: days(8), createdDaysAgo: 2 },
    ],
  },
  {
    slug: 'price-raised',
    events: [
      { reserveInr: 3_000_000, startsAt: days(-20), createdDaysAgo: 30 },
      { reserveInr: 3_500_000, startsAt: days(25), createdDaysAgo: 2 },
    ],
  },
  { slug: 'live-now', events: [{ reserveInr: 7_000_000, startsAt: hours(-1), endsAt: hours(3) }] },
  { slug: 'ended-only', events: [{ reserveInr: 8_000_000, startsAt: days(-3), endsAt: hours(-72 + 4) }] },
  { slug: 'price-low', publishedDaysAgo: 9, events: [{ reserveInr: 1_000_000, startsAt: days(20) }] },
  { slug: 'price-high', publishedDaysAgo: 8, events: [{ reserveInr: 9_000_000, startsAt: days(21) }] },
  {
    slug: 'chennai-flat',
    cityId: IDS.cityChennai,
    bankId: IDS.bankHdfc,
    events: [{ reserveInr: 4_500_000, startsAt: days(15) }],
  },
];

/** Same-title listings in one city, for the write service's slug suffixing. */
export const DUPLICATE_TITLE = '2 BHK Flat in Kothrud';

export async function insertFixtures(db: TestDb): Promise<Map<string, string>> {
  await db.insert(banks).values([
    { id: IDS.bankSbi, slug: 'sbi', name: 'State Bank of India', displayOrder: 1 },
    { id: IDS.bankHdfc, slug: 'hdfc-bank', name: 'HDFC Bank', displayOrder: 2 },
  ]);
  await db.insert(cities).values([
    { id: IDS.cityPune, slug: 'pune', name: 'Pune', state: 'Maharashtra', listingCount: 9 },
    { id: IDS.cityChennai, slug: 'chennai', name: 'Chennai', state: 'Tamil Nadu', listingCount: 1 },
  ]);
  await db
    .insert(categories)
    .values({ id: IDS.categoryFlat, slug: 'flat', name: 'Flat', assetType: 'residential', iconKey: 'building' });
  await db.insert(users).values(
    [IDS.userA, IDS.userB].map((id, index) => ({
      id,
      email: `user${index}@example.com`,
      emailNormalized: `user${index}@example.com`,
      passwordHash: 'not-a-real-hash',
      fullName: `Test User ${index}`,
      status: 'active' as const,
    })),
  );

  const ids = new Map<string, string>();
  for (const [index, seed] of LISTINGS.entries()) {
    const [row] = await db
      .insert(listings)
      .values({
        referenceNo: `TEST-${String(index).padStart(4, '0')}`,
        slug: seed.slug,
        title: seed.title ?? `Listing ${seed.slug}`,
        assetType: 'residential',
        status: seed.status ?? 'published',
        bankId: seed.bankId ?? IDS.bankSbi,
        cityId: seed.cityId ?? IDS.cityPune,
        categoryId: IDS.categoryFlat,
        locality: 'Kothrud',
        isFeatured: seed.isFeatured ?? false,
        publishedAt: days(-(seed.publishedDaysAgo ?? index)),
        deletedAt: seed.deleted ? days(-1) : null,
      })
      .returning({ id: listings.id });
    if (!row) throw new Error(`fixture ${seed.slug} was not inserted`);
    ids.set(seed.slug, row.id);

    for (const event of seed.events) {
      await db.insert(auctions).values({
        listingId: row.id,
        bankId: seed.bankId ?? IDS.bankSbi,
        reservePricePaise: BigInt(event.reserveInr) * 100n,
        emdAmountPaise: BigInt(event.reserveInr) * 10n,
        startsAt: event.startsAt,
        endsAt: event.endsAt ?? null,
        cancelledAt: event.cancelled ? days(-1) : null,
        isReauction: seed.slug === 'reauction' && event.reserveInr === 4_000_000,
        noticeUrl: `${NOTICE}${seed.slug}`,
        createdAt: days(-(event.createdDaysAgo ?? 1)),
      });
    }

    await db.insert(listingImages).values({ listingId: row.id, url: `https://example.com/${seed.slug}.jpg`, position: 0 });
  }

  return ids;
}
