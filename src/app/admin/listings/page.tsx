import type { Metadata } from 'next';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { FormSelect } from '@/components/ui/form-select';
import { Input } from '@/components/ui/input';
import { Pagination } from '@/components/ui/pagination';
import { LISTING_STATUS_LABEL } from '@/domain/listing-status';
import { SectionPage } from '@/components/layout/section-page';
import { DataTable } from '@/features/admin/components/data-table';
import { AuctionStatusBadge, ListingStatusBadge } from '@/features/admin/components/status-badges';
import { formatCount, formatDate, formatDateTime, formatInr } from '@/lib/format';
import { readSearchParams, withParams, type SearchParams } from '@/lib/search-params';
import { adminListingQuerySchema } from '@/lib/validation/admin-listing';
import { requirePagePermission } from '@/server/auth/current-user';
import { listAdminListings } from '@/server/services/admin/listing-admin-service';

export const metadata: Metadata = { title: 'Listings' };

const STATUS_OPTIONS = Object.entries(LISTING_STATUS_LABEL).map(([value, label]) => ({ value, label }));
const AUCTION_OPTIONS = [
  { value: 'UPCOMING', label: 'Upcoming' },
  { value: 'LIVE', label: 'Live now' },
  { value: 'ENDED', label: 'Ended' },
  { value: 'CANCELLED', label: 'Cancelled' },
];

export default async function AdminListingsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const session = await requirePagePermission('admin:access', '/admin/listings');
  const params = await searchParams;
  const query = readSearchParams(adminListingQuerySchema, params);
  const result = await listAdminListings(session, query);

  return (
    <SectionPage
      title="Listings"
      description={`${formatCount(result.total)} ${result.total === 1 ? 'listing' : 'listings'}`}
      action={
        <Button asChild>
          <Link href="/admin/listings/new">New listing</Link>
        </Button>
      }
    >
      {/* Remounted when the filters change, so Back and links update the fields too. */}
      <form key={JSON.stringify(query)} className="mb-4 grid gap-3 sm:grid-cols-[minmax(0,1fr)_11rem_11rem_auto]">
        <Input name="q" type="search" aria-label="Search" placeholder="Title, reference or address" defaultValue={query.q} />
        <FormSelect name="status" aria-label="Status" options={STATUS_OPTIONS} defaultValue={query.status} noChoice="Any status" />
        <FormSelect name="auctionStatus" aria-label="Auction" options={AUCTION_OPTIONS} defaultValue={query.auctionStatus} noChoice="Any auction" />
        <Button type="submit" variant="outline">
          Filter
        </Button>
      </form>

      <DataTable
        label="Listings"
        columns={['Listing', 'Status', 'Auction', 'Reserve', 'Bank', 'Updated']}
        empty="No listings match these filters."
      >
        {result.items.map((row) => (
          <tr key={row.id}>
            <td className="min-w-64">
              <Link href={`/admin/listings/${row.id}/edit`} className="font-medium text-ink-900 hover:text-brand-600 hover:underline">
                {row.title}
              </Link>
              <p className="text-xs text-ink-500">
                {row.referenceNo} · {row.cityName}
              </p>
            </td>
            <td>
              <ListingStatusBadge status={row.status} />
            </td>
            <td className="whitespace-nowrap">
              {row.auctionStatus ? <AuctionStatusBadge status={row.auctionStatus} /> : <span className="text-ink-400">None yet</span>}
              {row.auctionStartsAt ? <p className="mt-1 text-xs text-ink-500">{formatDateTime(row.auctionStartsAt)}</p> : null}
            </td>
            <td className="whitespace-nowrap tabular-nums">{row.reservePriceInr === null ? '–' : formatInr(row.reservePriceInr)}</td>
            <td>{row.bankName}</td>
            <td className="whitespace-nowrap text-ink-500">{formatDate(row.updatedAt)}</td>
          </tr>
        ))}
      </DataTable>
      <Pagination
        page={result.page}
        totalPages={result.totalPages}
        hrefFor={(page) => withParams('/admin/listings', params, { page })}
      />
    </SectionPage>
  );
}
