import type { Metadata } from 'next';
import { Breadcrumb } from '@/components/ui/breadcrumb';
import { Card } from '@/components/ui/card';
import { Chip } from '@/components/ui/chip';
import { Container } from '@/components/ui/container';
import { formatCount } from '@/lib/format';
import { getLocations } from '@/server/services/catalog-service';

export const metadata: Metadata = {
  title: 'Cities with bank auctions',
  description: 'Every city in India with a bank auction open for bidding, by state.',
  alternates: { canonical: '/cities' },
};

export const dynamic = 'force-dynamic';

export default async function CitiesPage() {
  const { states, cities } = await getLocations();

  return (
    <Container className="py-block">
      <Breadcrumb items={[{ label: 'Home', href: '/' }, { label: 'Cities' }]} />
      <h1 className="my-block font-display text-h3 font-extrabold text-ink-900">Cities with bank auctions</h1>
      {states.map((state) => (
        <Card key={state.slug} role="region" aria-labelledby={state.slug} className="mt-gap p-card">
          <h2 id={state.slug} className="text-h5 font-bold text-ink-900">
            {state.name}
          </h2>
          <ul className="mt-3 flex flex-wrap gap-2">
            {cities
              .filter((city) => city.state === state.name)
              .map((city) => (
                <li key={city.slug}>
                  <Chip href={`/cities/${city.slug}`}>
                    {city.name} <span>({formatCount(city.listingCount)})</span>
                  </Chip>
                </li>
              ))}
          </ul>
        </Card>
      ))}
    </Container>
  );
}
