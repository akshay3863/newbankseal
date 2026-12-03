import type { Metadata } from 'next';
import { SectionPage } from '@/components/layout/section-page';
import { SavedSearches } from '@/features/account/components/saved-searches';
import { readSearchParams, type SearchParams } from '@/lib/search-params';
import { exploreQuerySchema } from '@/lib/validation/listing';
import { requireSessionOrRedirect } from '@/server/auth/current-user';
import { listSavedSearches } from '@/server/services/account-service';
import { getSearchOptions } from '@/server/services/catalog-service';

export const metadata: Metadata = { title: 'Saved searches' };

export default async function SavedSearchesPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const params = await searchParams;
  // "Save this search" on the browse page arrives with its filters in the query string.
  const { q, city, state, bank, category, possession, minReserveInr, maxReserveInr } = readSearchParams(exploreQuerySchema, params);
  const prefill = { q, city, state, bank, category, possession, minReserveInr, maxReserveInr };
  const hasPrefill = Object.values(prefill).some((value) => value !== undefined);

  const query = new URLSearchParams(
    Object.entries(prefill).flatMap(([key, value]) => (value === undefined ? [] : [[key, String(value)]])),
  ).toString();
  const session = await requireSessionOrRedirect(`/account/saved-searches${query ? `?${query}` : ''}`);
  const [searches, options] = await Promise.all([listSavedSearches(session), getSearchOptions()]);

  return (
    <SectionPage title="Saved searches" description="We can email you when new auctions match.">
      <SavedSearches key={query} searches={searches} options={options} prefill={hasPrefill ? prefill : null} />
    </SectionPage>
  );
}
