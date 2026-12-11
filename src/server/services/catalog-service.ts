import 'server-only';

import { unstable_cache } from 'next/cache';
import type { BankFacet, CityFacet, InventoryFacts, ListingSearchResult, LocationIndex } from '@/domain/listing';
import type { BankProfile } from '@/domain/bank-branch';
import {
  findBankProfile,
  findBanks,
  findCategories,
  findCity,
  findInventoryFacts,
  findLocationIndex,
} from '@/server/repositories/catalog-repository';
import { findOpenJobs, findPublishedArticles } from '@/server/repositories/content-repository';
import { findSitemapListings, searchListings } from '@/server/repositories/listing-repository';

/**
 * Public reference data behind the filters — `GET /api/banks` and `GET /api/locations`.
 * Identical for every visitor and holds nothing private.
 */

/** Every bank, in display order. Bounded: the repository caps the list at 100. */
export function getBanks(): Promise<BankFacet[]> {
  return findBanks(100);
}

export function getLocations(): Promise<LocationIndex> {
  return findLocationIndex();
}

export interface SearchOptions {
  cities: Array<{ value: string; label: string }>;
  banks: Array<{ value: string; label: string }>;
  categories: Array<{ value: string; label: string }>;
}

/** Choices for the saved-search form, by the slugs a search stores. */
export async function getSearchOptions(): Promise<SearchOptions> {
  const [locations, banks, categories] = await Promise.all([findLocationIndex(), findBanks(100), findCategories()]);
  const option = ({ slug, name }: { slug: string; name: string }) => ({ value: slug, label: name });
  return { cities: locations.cities.map(option), banks: banks.map(option), categories: categories.map(option) };
}

/** City suggestions for sign-up's location fields: every catalog city, with its state. */
export async function getSignUpCities(): Promise<Array<{ name: string; state: string }>> {
  const { cities } = await findLocationIndex();
  return cities.map(({ name, state }) => ({ name, state }));
}

export interface InventoryPageData {
  results: ListingSearchResult;
  facts: InventoryFacts;
}

/** `/banks/[slug]`. Null when there is no such bank. */
export async function getBankPage(
  slug: string,
  page: number,
): Promise<(InventoryPageData & { bank: BankProfile }) | null> {
  const bank = await findBankProfile(slug);
  if (!bank) return null;
  const [results, facts] = await Promise.all([searchListings({ bank: slug, page, sort: 'soonest' }), findInventoryFacts({ bank: slug })]);
  return { bank, results, facts };
}

/** `/cities/[slug]`. Null when there is no such city. */
export async function getCityPage(
  slug: string,
  page: number,
): Promise<(InventoryPageData & { city: Omit<CityFacet, 'listingCount'> }) | null> {
  const city = await findCity(slug);
  if (!city) return null;
  const [results, facts] = await Promise.all([searchListings({ city: slug, page, sort: 'soonest' }), findInventoryFacts({ city: slug })]);
  return { city, results, facts };
}

/**
 * Everything `sitemap.xml` lists that comes from the database. Banks and cities only while
 * they have something for sale: an empty page is not worth a visit from a search engine.
 */
export const getSitemapData = unstable_cache(
  async () => {
    const [listings, banks, locations, articles, jobs] = await Promise.all([
      findSitemapListings(),
      findBanks(100),
      findLocationIndex(),
      findPublishedArticles(50, { forSearchEngines: true }),
      findOpenJobs({ forSearchEngines: true }),
    ]);
    return {
      listings,
      banks: banks.filter((bank) => bank.listingCount > 0).map((bank) => bank.slug),
      cities: locations.cities.map((city) => city.slug),
      jobs: jobs.map((job) => job.slug),
      articles: articles.map(({ kind, slug, publishedAt }) => ({ kind, slug, publishedAt })),
    };
  },
  ['sitemap-data-v2'],
  { revalidate: 3600, tags: ['listings', 'catalog', 'articles'] },
);
