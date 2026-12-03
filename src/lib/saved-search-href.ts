import type { SavedSearchFilters } from '@/domain/account';

/** The browse page showing a saved search's results. It has no filter for the start window. */
export function savedSearchHref({ auctionWithinDays: _days, ...filters }: SavedSearchFilters): string {
  const params = Object.entries(filters).flatMap(([key, value]) => (value === undefined ? [] : [[key, String(value)]]));
  return `/explore?${new URLSearchParams(params)}`;
}
