import type { Metadata } from 'next';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { SectionPage } from '@/components/layout/section-page';
import { CityForm } from '@/features/admin/components/catalog-forms';
import { DataTable } from '@/features/admin/components/data-table';
import { formatCount } from '@/lib/format';
import { readSearchParams, type SearchParams } from '@/lib/search-params';
import { adminCityQuerySchema } from '@/lib/validation/admin-catalog';
import { requirePagePermission } from '@/server/auth/current-user';
import { listAdminCities } from '@/server/services/admin/catalog-admin-service';

export const metadata: Metadata = { title: 'Locations' };

export default async function AdminLocationsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const session = await requirePagePermission('location:manage', '/admin/locations');
  const query = readSearchParams(adminCityQuerySchema, await searchParams);
  const cities = await listAdminCities(session, query);

  return (
    <SectionPage title="Locations" action={<CityForm />}>
      <form className="mb-4 flex max-w-md gap-3">
        <Input name="q" type="search" aria-label="Search cities" placeholder="City name" defaultValue={query.q} />
        <Button type="submit" variant="outline">
          Search
        </Button>
      </form>
      <DataTable label="Cities" columns={['City', 'State', 'Published listings', 'Edit']} empty="No cities match.">
        {cities.map((city) => (
          <tr key={city.id}>
            <td className="font-medium text-ink-900">{city.name}</td>
            <td>{city.state}</td>
            <td className="tabular-nums">{formatCount(city.listingCount)}</td>
            <td>
              <CityForm city={city} />
            </td>
          </tr>
        ))}
      </DataTable>
    </SectionPage>
  );
}
