import 'server-only';

import { unstable_cache } from 'next/cache';
import type { ArticleCard, BankFacet, CategoryFacet, CityFacet, ListingCard, SiteFigures, StateFacet } from '@/domain/listing';
import {
  findBanks,
  findCategories,
  findCitiesWithListings,
  findOpenFigures,
  findPopularCities,
  findStateFacets,
} from '@/server/repositories/catalog-repository';
import { findPublishedArticles } from '@/server/repositories/content-repository';
import {
  findFeaturedListings,
  findRecentListings,
} from '@/server/repositories/listing-repository';

export interface HomepageData {
  recentListings: ListingCard[];
  featuredListings: ListingCard[];
  citiesWithListings: CityFacet[];
  vehicleCities: CityFacet[];
  commercialCities: CityFacet[];
  popularCities: CityFacet[];
  states: StateFacet[];
  banks: BankFacet[];
  categories: CategoryFacet[];
  articles: ArticleCard[];
}

/**
 * Aggregates every read the marketing homepage needs.
 *
 * The queries are issued concurrently and the whole result is cached for five
 * minutes. Homepage content is public and slow-changing, so serving it from cache
 * keeps a traffic spike off Postgres entirely — the connection pool stays available
 * for authenticated work.
 */
const loadHomepageData = unstable_cache(
  async (): Promise<HomepageData> => {
    const [recentListings, featuredListings, citiesWithListings, vehicleCities, commercialCities, popularCities, states, banks, categories, articles] =
      await Promise.all([
        findRecentListings(12),
        findFeaturedListings(12),
        findCitiesWithListings(24),
        findCitiesWithListings(12, 'vehicle-auctions'),
        findCitiesWithListings(12, 'commercial-auctions'),
        findPopularCities(12),
        findStateFacets(),
        findBanks(16),
        findCategories(),
        findPublishedArticles(3, { kind: 'article' }),
      ]);

    return {
      recentListings,
      featuredListings,
      citiesWithListings,
      vehicleCities,
      commercialCities,
      popularCities,
      states,
      banks,
      categories,
      articles,
    };
  },
  // Bumped whenever `HomepageData` changes shape, so a cached entry from before the
  // change is never served to code that expects the new one.
  ['homepage-data-v5'],
  { revalidate: 300, tags: ['listings', 'catalog', 'articles'] },
);

export function getHomepageData(): Promise<HomepageData> {
  return loadHomepageData();
}

/** On the homepage and beside the sign-in form, so cached on its own. */
export const getSiteFigures: () => Promise<SiteFigures> = unstable_cache(() => findOpenFigures(), ['site-figures'], {
  revalidate: 300,
  tags: ['listings'],
});
