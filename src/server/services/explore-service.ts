import 'server-only';

import { unstable_cache } from 'next/cache';
import type {
  BankFacet,
  CategoryFacet,
  ListingSearchResult,
  LocalityFacet,
} from '@/domain/listing';
import type { ExploreQuery } from '@/lib/validation/listing';
import { findBanks, findBranchName, findCategories, findCity } from '@/server/repositories/catalog-repository';
import { findLocalityFacets, searchListings } from '@/server/repositories/listing-repository';

export interface ExplorePageData {
  results: ListingSearchResult;
  localities: LocalityFacet[];
  banks: BankFacet[];
  categories: CategoryFacet[];
  /** Display name for the active city filter, when one is applied. */
  cityName: string | null;
  /** Display name for the active branch filter, e.g. "SBI Vachhra". */
  branchName: string | null;
}

/** The filter options are the same for every visitor, so they are shared; see `home-service`. */
const loadFilterOptions = unstable_cache(
  async () => {
    const [banks, categories] = await Promise.all([findBanks(16), findCategories()]);
    return { banks, categories };
  },
  ['explore-filter-options'],
  { revalidate: 300, tags: ['listings', 'catalog'] },
);

/**
 * Aggregates everything the browse page renders.
 *
 * The results are not cached, unlike the homepage: they depend on the visitor's filters, so
 * a shared cache would thrash. The listing query is bounded by page size.
 */
export async function getExplorePageData(query: ExploreQuery): Promise<ExplorePageData> {
  const [results, options, city, localities, branchName] = await Promise.all([
    searchListings(query),
    loadFilterOptions(),
    query.city ? findCity(query.city) : null,
    // Localities are scoped to a city, so there is nothing to show until one is chosen.
    query.city ? findLocalityFacets(query.city, 10) : [],
    query.bank && query.branch ? findBranchName(query.bank, query.branch) : null,
  ]);

  return { results, localities, ...options, cityName: city?.name ?? null, branchName };
}

/**
 * One page of public search results — `GET /api/listings` (ADR D13: the API wraps the
 * same repository call the browse page makes, so the two cannot return different lots).
 */
export function searchPublicListings(query: ExploreQuery): Promise<ListingSearchResult> {
  return searchListings(query);
}
