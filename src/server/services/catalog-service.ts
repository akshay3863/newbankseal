import 'server-only';

import type { BankFacet, LocationIndex } from '@/domain/listing';
import { findBanks, findLocationIndex } from '@/server/repositories/catalog-repository';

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
