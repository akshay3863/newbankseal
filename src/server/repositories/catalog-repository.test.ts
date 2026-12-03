import { eq } from 'drizzle-orm';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { categories, cities, listings } from '@/db/schema';
import { createTestDb, type TestDb } from '@/test/db';
import { insertFixtures, NOW } from '@/test/fixtures';

const state = vi.hoisted(() => ({ db: undefined as unknown as TestDb }));
vi.mock('@/db/client', () => ({
  get db() {
    return state.db;
  },
}));

const catalog = await import('./catalog-repository');
const { searchListings } = await import('./listing-repository');

const pairs = (rows: Array<{ slug: string; listingCount: number }>) => rows.map((row) => [row.slug, row.listingCount]);

beforeAll(async () => {
  state.db = await createTestDb();
  await insertFixtures(state.db);
  // A second category and a popular city with nothing in it.
  await state.db.insert(categories).values({
    id: '30000000-0000-4000-8000-000000000002',
    slug: 'vehicle-auctions',
    name: 'Vehicles',
    assetType: 'vehicle',
    iconKey: 'vehicle',
    displayOrder: 9,
  });
  await state.db.update(listings).set({ categoryId: '30000000-0000-4000-8000-000000000002' }).where(eq(listings.slug, 'price-low'));
  await state.db.insert(cities).values({ slug: 'agra', name: 'Agra', state: 'Uttar Pradesh', isPopular: 1, listingCount: 100 });
});

describe('counts', () => {
  it('match what the link beside them shows', async () => {
    // Eight published in Pune, one of them already ended. The stored counter says nine.
    expect(pairs(await catalog.findCitiesWithListings(24, undefined, NOW))).toEqual([
      ['pune', 7],
      ['chennai', 1],
    ]);
    for (const { slug, listingCount } of await catalog.findCitiesWithListings(24, undefined, NOW)) {
      expect((await searchListings({ city: slug }, NOW)).total).toBe(listingCount);
    }
    expect(pairs(await catalog.findBanks(10, NOW))).toEqual([
      ['sbi', 7],
      ['hdfc-bank', 1],
    ]);
    expect(pairs(await catalog.findCategories(NOW))).toEqual([
      ['flat', 7],
      ['vehicle-auctions', 1],
    ]);
  });

  it('can be narrowed to one category', async () => {
    expect(pairs(await catalog.findCitiesWithListings(24, 'vehicle-auctions', NOW))).toEqual([['pune', 1]]);
  });

  it('keep a popular city with nothing in it, at zero', async () => {
    expect(pairs(await catalog.findPopularCities(12, NOW))).toEqual([['agra', 0]]);
  });

  it('add up per state, and only offer locations that lead somewhere', async () => {
    expect(await catalog.findStateFacets(NOW)).toEqual([
      { name: 'Maharashtra', listingCount: 7 },
      { name: 'Tamil Nadu', listingCount: 1 },
    ]);
    const index = await catalog.findLocationIndex(NOW);
    expect(pairs(index.states)).toEqual([
      ['maharashtra', 7],
      ['tamil-nadu', 1],
    ]);
    expect(index.cities.map((city) => city.slug)).not.toContain('agra');
    // The slug computed here is the one the browse filter understands.
    expect((await searchListings({ state: 'tamil-nadu' }, NOW)).total).toBe(1);
  });
});

it('finds one bank or city by its slug', async () => {
  expect(await catalog.findBank('sbi')).toMatchObject({ name: 'State Bank of India' });
  expect(await catalog.findCity('pune')).toEqual({ slug: 'pune', name: 'Pune', state: 'Maharashtra' });
  expect(await catalog.findCity('nowhere')).toBeNull();
});
