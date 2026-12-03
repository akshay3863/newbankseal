import 'server-only';

import { revalidateTag } from 'next/cache';
import type { BankFacet, LocationIndex } from '@/domain/listing';
import { logger } from '@/lib/logger';
import { findBanks, findCategories, findLocationIndex, refreshListingCounters } from '@/server/repositories/catalog-repository';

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

/**
 * Bring the cached per-city, per-bank and per-category counts back in line with what is
 * published. For the scheduled job (06 owns the cron route, `/api/internal/**`); it is
 * not a user action, so it takes no session. Idempotent and cheap when nothing changed.
 */
export async function refreshCatalogCounters(): Promise<{ cities: number; banks: number; categories: number }> {
  const changed = await refreshListingCounters();
  if (changed.cities + changed.banks + changed.categories > 0) {
    try {
      revalidateTag('catalog');
    } catch (error) {
      // Outside a request (a script) there is no cache to drop; the counts are written.
      logger.warn('catalog.cache_invalidation_skipped', { error });
    }
  }
  return changed;
}
