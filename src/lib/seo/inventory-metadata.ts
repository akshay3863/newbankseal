import type { Metadata } from 'next';
import type { ListingSearchResult } from '@/domain/listing';

/** Metadata for a bank's or city's page. Kept out of search results while it has no auctions. */
export function inventoryMetadata({
  path,
  title,
  description,
  results: { page, total },
}: {
  path: string;
  title: string;
  description: string;
  results: ListingSearchResult;
}): Metadata {
  if (total === 0) return { title, description, robots: { index: false, follow: true } };
  return {
    title: page > 1 ? `${title}, page ${page}` : title,
    description,
    // Each page of results is its own page: it lists different auctions.
    alternates: { canonical: page > 1 ? `${path}?page=${page}` : path },
  };
}
