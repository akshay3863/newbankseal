import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { cache } from 'react';
import { InventoryPage } from '@/features/explore/components/inventory-page';
import { readSearchParams, type SearchParams } from '@/lib/search-params';
import { inventoryMetadata } from '@/lib/seo/inventory-metadata';
import { inventoryPageQuerySchema } from '@/lib/validation/listing';
import { getCityPage } from '@/server/services/catalog-service';

export const dynamic = 'force-dynamic';

interface Props {
  params: Promise<{ slug: string }>;
  searchParams: Promise<SearchParams>;
}

/** Shared by the page and its metadata, so one visit is one set of queries. */
const load = cache(async (slug: string, page: number) => getCityPage(slug, page));
const read = async ({ params, searchParams }: Props) =>
  load((await params).slug, readSearchParams(inventoryPageQuerySchema, await searchParams).page);

export async function generateMetadata(props: Props): Promise<Metadata> {
  const data = await read(props);
  if (!data) return { title: 'City not found' };
  return inventoryMetadata({
    path: `/cities/${data.city.slug}`,
    title: `Bank auctions in ${data.city.name}`,
    description: `Bank-auctioned properties, vehicles and assets in ${data.city.name}, ${data.city.state}: reserve prices, EMD and auction dates.`,
    results: data.results,
  });
}

export default async function CityPage(props: Props) {
  const data = await read(props);
  if (!data) notFound();
  const { city, results, facts } = data;

  return (
    <InventoryPage
      path={`/cities/${city.slug}`}
      breadcrumb={[{ label: 'Home', href: '/' }, { label: 'Cities', href: '/cities' }, { label: city.name }]}
      title={`Bank auctions in ${city.name}`}
      scope={`in ${city.name}`}
      results={results}
      facts={facts}
      relatedTitle="Banks selling here"
      relatedHref={(bank) => `/explore?city=${city.slug}&bank=${bank}`}
      filterHref={`/explore?city=${city.slug}`}
    />
  );
}
