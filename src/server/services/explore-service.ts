import 'server-only';

import { and, eq, isNull } from 'drizzle-orm';
import { unstable_cache } from 'next/cache';
import { db } from '@/db/client';
import { users } from '@/db/schema';
import type {
  BankFacet,
  CategoryFacet,
  ListingSearchResult,
  LocalityFacet,
  LocationIndex,
} from '@/domain/listing';
import { stateSlug } from '@/domain/listing';
import type { ExploreQuery } from '@/lib/validation/listing';
import type { SessionContext } from '@/server/auth/session';
import { findBanks, findBranchName, findCategories, findCity, findLocationIndex } from '@/server/repositories/catalog-repository';
import { findLocalityFacets, searchListings } from '@/server/repositories/listing-repository';
import { cityNamed } from './local-listings-service';

export interface ExplorePageData {
  results: ListingSearchResult;
  localities: LocalityFacet[];
  banks: BankFacet[];
  categories: CategoryFacet[];
  /** Display name for the active city filter, when one is applied. */
  cityName: string | null;
  /** Display name for the active branch filter, e.g. "SBI Vachhra". */
  branchName: string | null;
  /** States and cities with open auctions, for the location dropdowns. */
  locations: LocationIndex;
}

/** The filter options are the same for every visitor, so they are shared; see `home-service`. */
const loadFilterOptions = unstable_cache(
  async () => {
    const [banks, categories, locations] = await Promise.all([findBanks(16), findCategories(), findLocationIndex()]);
    return { banks, categories, locations };
  },
  ['explore-filter-options-v2'],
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

/** Where the browse page starts when the visitor has not chosen a place. */
export interface DefaultLocation {
  city?: string;
  state?: string;
  source: 'profile' | 'network';
}

/**
 * A starting place for `/explore` with no city or state chosen: the visitor's own city.
 *
 * First the city and state the user gave at sign-up, then the city their network
 * address is in (Vercel's header, for anyone). Only places that have open auctions are
 * chosen, falling back from the city to its state, so the page never opens on an empty
 * result. Null when neither points anywhere useful: the page then shows all of India.
 */
export async function resolveDefaultLocation(
  session: SessionContext | null,
  networkCity: string | null,
): Promise<DefaultLocation | null> {
  const { locations } = await loadFilterOptions();

  if (session) {
    const [profile] = await db
      .select({ city: users.city, state: users.state })
      .from(users)
      .where(and(eq(users.id, session.user.id), isNull(users.deletedAt)))
      .limit(1);
    if (profile?.city) {
      const city = cityNamed(locations.cities, profile.city);
      // A same-named city in another state is not theirs (there are two Aurangabads).
      if (city && (!profile.state || city.state === profile.state)) {
        return { city: city.slug, state: stateSlug(city.state), source: 'profile' };
      }
    }
    if (profile?.state) {
      const state = locations.states.find((entry) => entry.name === profile.state);
      if (state) return { state: state.slug, source: 'profile' };
    }
  }

  if (networkCity) {
    const city = cityNamed(locations.cities, networkCity);
    if (city) return { city: city.slug, state: stateSlug(city.state), source: 'network' };
  }
  return null;
}

/**
 * One page of public search results — `GET /api/listings` (ADR D13: the API wraps the
 * same repository call the browse page makes, so the two cannot return different lots).
 */
export function searchPublicListings(query: ExploreQuery): Promise<ListingSearchResult> {
  return searchListings(query);
}
