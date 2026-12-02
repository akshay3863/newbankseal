import { beforeAll, describe, expect, it, vi } from 'vitest';
import { createTestDb, type TestDb } from '@/test/db';
import { insertFixtures, NOW } from '@/test/fixtures';

/** 02 acceptance: public scope, filters, pagination, multi-auction display, provenance. */

const holder = vi.hoisted(() => ({ db: undefined as unknown as TestDb }));
vi.mock('@/db/client', () => ({
  get db() {
    return holder.db;
  },
}));

const repo = await import('./listing-repository');

let ids: Map<string, string>;

beforeAll(async () => {
  holder.db = await createTestDb();
  ids = await insertFixtures(holder.db);
}, 30_000);

const slugs = (items: Array<{ slug: string }>) => items.map((item) => item.slug).sort();

describe('publicScope', () => {
  it('hides draft, closed, cancelled and soft-deleted listings from every read', async () => {
    const hidden = ['status-draft', 'status-closed', 'status-cancelled', 'deleted-published'];

    const all = await repo.searchListings({ perPage: 50 }, NOW);
    const ended = await repo.searchListings({ perPage: 50, auctionStatus: 'ENDED' }, NOW);
    for (const slug of hidden) {
      expect(slugs(all.items)).not.toContain(slug);
      expect(slugs(ended.items)).not.toContain(slug);
      expect(await repo.findListingBySlug(slug, { canViewProtected: true, now: NOW })).toBeNull();
      expect(await repo.findPublicListingId(slug)).toBeNull();
    }
  });
});

describe('searchListings', () => {
  it('defaults to auctions a buyer can still act on', async () => {
    const result = await repo.searchListings({ perPage: 50 }, NOW);
    expect(slugs(result.items)).toEqual(
      ['chennai-flat', 'live-now', 'price-high', 'price-low', 'price-raised', 'reauction', 'three-events', 'undated'].sort(),
    );
    expect(result.items.every((card) => card.auctionStatus === 'UPCOMING' || card.auctionStatus === 'LIVE')).toBe(true);
  });

  it('filters by derived auction status', async () => {
    expect(slugs((await repo.searchListings({ auctionStatus: 'LIVE' }, NOW)).items)).toEqual(['live-now']);
    expect(slugs((await repo.searchListings({ auctionStatus: 'ENDED' }, NOW)).items)).toEqual(['ended-only']);
  });

  it('applies reserve bounds inclusively, against the displayed auction', async () => {
    const result = await repo.searchListings({ minReserveInr: 1_000_000, maxReserveInr: 4_000_000, perPage: 50 }, NOW);
    // `reauction` displays its ₹40L upcoming event, not the ₹50L ended one.
    expect(slugs(result.items)).toEqual(['price-low', 'price-raised', 'reauction', 'undated']);
  });

  it('filters by state slug, city and bank', async () => {
    expect(slugs((await repo.searchListings({ state: 'tamil-nadu' }, NOW)).items)).toEqual(['chennai-flat']);
    expect(slugs((await repo.searchListings({ city: 'chennai' }, NOW)).items)).toEqual(['chennai-flat']);
    expect(slugs((await repo.searchListings({ bank: 'hdfc-bank' }, NOW)).items)).toEqual(['chennai-flat']);
  });

  it('treats LIKE wildcards in the search text literally', async () => {
    expect((await repo.searchListings({ q: '%' }, NOW)).total).toBe(0);
  });

  it('paginates without losing or repeating a listing', async () => {
    const seen: string[] = [];
    for (let page = 1; page <= 4; page += 1) {
      const result = await repo.searchListings({ perPage: 2, page, sort: 'price_asc' }, NOW);
      expect(result.total).toBe(8);
      expect(result.totalPages).toBe(4);
      seen.push(...result.items.map((item) => item.slug));
    }
    expect(seen).toHaveLength(8);
    expect(new Set(seen).size).toBe(8);
  });

  it('sorts by the displayed reserve', async () => {
    const result = await repo.searchListings({ sort: 'price_desc', perPage: 2 }, NOW);
    expect(result.items.map((item) => item.reservePriceInr)).toEqual([9_000_000, 7_000_000]);
  });

  it('clamps page and page size instead of trusting them', async () => {
    const result = await repo.searchListings({ page: 1_000_000, perPage: 10_000 }, NOW);
    expect(result.page).toBe(500);
    expect(result.perPage).toBe(50);
  });
});

describe('cards', () => {
  it('show the next auction and a price drop computed from the previous event', async () => {
    const [card] = (await repo.searchListings({ q: 'reauction' }, NOW)).items;
    expect(card).toMatchObject({
      slug: 'reauction',
      reservePriceInr: 4_000_000,
      previousReservePriceInr: 5_000_000,
      priceDropPercent: 20,
      isReauction: true,
      auctionStatus: 'UPCOMING',
    });
  });

  it('measure the drop from the notice recorded just before, even a cancelled one', async () => {
    const [card] = (await repo.searchListings({ q: 'three-events' }, NOW)).items;
    // The cancelled ₹55L notice was a real published figure; ₹50L is a 9% cut from it.
    expect(card).toMatchObject({ reservePriceInr: 5_000_000, previousReservePriceInr: 5_500_000, priceDropPercent: 9 });
  });

  it('do not claim a drop when the reserve was revised upward', async () => {
    const [card] = (await repo.searchListings({ q: 'price-raised' }, NOW)).items;
    expect(card).toMatchObject({ reservePriceInr: 3_500_000, previousReservePriceInr: null, priceDropPercent: null });
    const detail = await repo.findListingBySlug('price-raised', { canViewProtected: false, now: NOW });
    expect(detail).toMatchObject({ previousReservePriceInr: null, priceDropPercent: null });
  });
});

describe('findListingBySlug', () => {
  it('displays the upcoming event of a listing with ended, cancelled and upcoming events', async () => {
    const detail = await repo.findListingBySlug('three-events', { canViewProtected: false, now: NOW });
    expect(detail?.auction).toMatchObject({ status: 'UPCOMING', reservePriceInr: 5_000_000 });
    expect(detail?.reservePriceInr).toBe(5_000_000);
    expect(detail?.auctionHistory.map((event) => event.status)).toEqual(['UPCOMING', 'CANCELLED', 'ENDED']);
  });

  it('keeps an ended listing reachable with its ended state', async () => {
    const detail = await repo.findListingBySlug('ended-only', { canViewProtected: false, now: NOW });
    expect(detail?.auction?.status).toBe('ENDED');
  });

  it('shows an undated auction as upcoming, date to be announced', async () => {
    const detail = await repo.findListingBySlug('undated', { canViewProtected: false, now: NOW });
    expect(detail?.auction).toMatchObject({ status: 'UPCOMING', startsAt: null });
  });

  it('carries the bank notice as public provenance', async () => {
    const detail = await repo.findListingBySlug('live-now', { canViewProtected: false, now: NOW });
    expect(detail?.auction?.source).toEqual({
      noticeUrl: 'https://example.com/demo-notice/live-now',
      reference: null,
      lastVerifiedAt: null,
    });
  });

  it('withholds protected fields from an unentitled viewer', async () => {
    const detail = await repo.findListingBySlug('live-now', { canViewProtected: false, now: NOW });
    expect(detail?.borrowerName).toEqual({ locked: true });
    expect(detail?.bankContact).toEqual({ locked: true, name: null, phone: null, email: null });
  });

  it('agrees with the card about which auction is shown', async () => {
    for (const slug of ['three-events', 'reauction', 'live-now', 'undated']) {
      const detail = await repo.findListingBySlug(slug, { canViewProtected: false, now: NOW });
      const [card] = (await repo.searchListings({ q: slug }, NOW)).items;
      expect({ slug, price: card?.reservePriceInr, status: card?.auctionStatus }).toEqual({
        slug,
        price: detail?.reservePriceInr,
        status: detail?.auction?.status,
      });
    }
  });
});

describe('rails', () => {
  it('only feature actionable listings', async () => {
    expect(slugs(await repo.findFeaturedListings(12, NOW))).toEqual(['three-events']);
    const recent = await repo.findRecentListings(50, NOW);
    expect(recent.some((card) => card.slug === 'ended-only')).toBe(false);
  });

  it('exclude the current listing from similar listings', async () => {
    const id = ids.get('live-now') ?? '';
    const similar = await repo.findSimilarListings(id, 'pune', 50, NOW);
    expect(slugs(similar)).not.toContain('live-now');
    expect(similar.length).toBeGreaterThan(0);
  });
});
