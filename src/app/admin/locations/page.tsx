import type { Metadata } from 'next';
import Link from 'next/link';
import { SectionPage } from '@/components/layout/section-page';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { FormSelect } from '@/components/ui/form-select';
import { Input } from '@/components/ui/input';
import { INDIAN_STATES } from '@/domain/listing';
import { DataTable } from '@/features/admin/components/data-table';
import { formatCount } from '@/lib/format';
import { readSearchParams, type SearchParams } from '@/lib/search-params';
import { adminCityQuerySchema } from '@/lib/validation/admin-catalog';
import { requirePagePermission } from '@/server/auth/current-user';
import { listAdminCities } from '@/server/services/admin/catalog-admin-service';

export const metadata: Metadata = { title: 'Locations' };

const STATE_OPTIONS = INDIAN_STATES.map((state) => ({ value: state, label: state }));

export default async function AdminLocationsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const session = await requirePagePermission('location:manage', '/admin/locations');
  const query = readSearchParams(adminCityQuerySchema, await searchParams);
  const cities = await listAdminCities(session, query);
  const filtered = Boolean(query.q || query.state);

  return (
    <SectionPage
      title="Locations"
      description="The cities listings and bank branches are placed in. Each city's state is where both appear in filters."
      action={
        <Button asChild>
          <Link href="/admin/locations/new">Add city</Link>
        </Button>
      }
    >
      {/* A plain GET form: the filters live in the address, so a filtered list can be bookmarked. */}
      <form role="search" className="mb-4 flex flex-wrap items-end gap-3">
        <Input name="q" type="search" aria-label="Search cities" placeholder="City name" defaultValue={query.q} className="w-56" />
        <div className="w-56">
          <FormSelect name="state" aria-label="Filter by state" defaultValue={query.state} noChoice="All states" options={STATE_OPTIONS} />
        </div>
        <Button type="submit" variant="outline">
          Search
        </Button>
        {filtered ? (
          <Link href="/admin/locations" className="text-meta font-medium text-brand-600 hover:underline">
            Clear
          </Link>
        ) : null}
        <p className="ml-auto text-meta text-ink-500" role="status">
          {formatCount(cities.length)} {cities.length === 1 ? 'city' : 'cities'}
          {query.state ? ` in ${query.state}` : ''}
        </p>
      </form>

      <DataTable label="Cities" columns={['City', 'State', 'Bank branches', 'Published listings']} empty={filtered ? 'No cities match.' : 'No cities yet.'}>
        {cities.map((city) => (
          <tr key={city.id}>
            <td>
              <Link href={`/admin/locations/${city.id}`} className="font-medium text-ink-900 hover:text-brand-600 hover:underline">
                {city.name}
              </Link>
              {city.isPopular ? (
                <Badge tone="success" className="ml-2">
                  Popular
                </Badge>
              ) : null}
              <p className="text-xs text-ink-500">{city.slug}</p>
            </td>
            <td>
              <Link href={`/admin/locations?state=${encodeURIComponent(city.state)}`} className="text-ink-600 hover:text-brand-600 hover:underline">
                {city.state}
              </Link>
            </td>
            <td className="tabular-nums">{formatCount(city.branchCount)}</td>
            <td className="tabular-nums">
              {formatCount(city.listingCount)}
              {city.totalListings > city.listingCount ? (
                <span className="text-xs text-ink-500"> of {formatCount(city.totalListings)}</span>
              ) : null}
            </td>
          </tr>
        ))}
      </DataTable>
    </SectionPage>
  );
}
