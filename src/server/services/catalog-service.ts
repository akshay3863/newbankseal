import 'server-only';

import type { BankFacet, LocationIndex } from '@/domain/listing';
import { findBanks, findCategories, findLocationIndex } from '@/server/repositories/catalog-repository';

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
