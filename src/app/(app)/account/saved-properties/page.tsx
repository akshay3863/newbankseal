import type { Metadata } from 'next';
import Link from 'next/link';
import { SectionPage } from '@/components/layout/section-page';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Pagination } from '@/components/ui/pagination';
import { ListingRow } from '@/features/explore/components/listing-row';
import { readSearchParams, type SearchParams } from '@/lib/search-params';
import { savedListingsQuerySchema } from '@/lib/validation/account';
import { requireSessionOrRedirect } from '@/server/auth/current-user';
import { listSavedListings } from '@/server/services/account-service';

export const metadata: Metadata = { title: 'Saved properties' };

export default async function SavedPropertiesPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const session = await requireSessionOrRedirect('/account/saved-properties');
  const result = await listSavedListings(session, readSearchParams(savedListingsQuerySchema, await searchParams));

  return (
    <SectionPage title="Saved properties">
      {result.items.length === 0 ? (
        <Card className="p-card text-center">
          <p className="text-sm text-ink-500">Properties you save will appear here, with their auction dates.</p>
          <Button asChild className="mt-4">
            <Link href="/explore">Browse auctions</Link>
          </Button>
        </Card>
      ) : (
        <div className="space-y-3">
          {result.items.map((listing) => (
            <ListingRow key={listing.id} listing={listing} />
          ))}
          <Pagination
            page={result.page}
            totalPages={result.totalPages}
            hrefFor={(page) => `/account/saved-properties?page=${page}`}
          />
        </div>
      )}
    </SectionPage>
  );
}
