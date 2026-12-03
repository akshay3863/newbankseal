import 'server-only';

import { revalidateTag } from 'next/cache';
import type { BankFacet, LocationIndex } from '@/domain/listing';
import { logger } from '@/lib/logger';
import { findBanks, findLocationIndex, refreshListingCounters } from '@/server/repositories/catalog-repository';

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
