import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { cache } from 'react';
import { BankLogo } from '@/components/ui/bank-logo';
import { BankProfileCards } from '@/features/explore/components/bank-profile';
import { InventoryPage } from '@/features/explore/components/inventory-page';
import { readSearchParams, type SearchParams } from '@/lib/search-params';
import { inventoryMetadata } from '@/lib/seo/inventory-metadata';
import { inventoryPageQuerySchema } from '@/lib/validation/listing';
import { getBankPage } from '@/server/services/catalog-service';

export const dynamic = 'force-dynamic';

interface Props {
  params: Promise<{ slug: string }>;
  searchParams: Promise<SearchParams>;
}

/** Shared by the page and its metadata, so one visit is one set of queries. */
const load = cache(async (slug: string, page: number) => getBankPage(slug, page));
const read = async ({ params, searchParams }: Props) =>
  load((await params).slug, readSearchParams(inventoryPageQuerySchema, await searchParams).page);

export async function generateMetadata(props: Props): Promise<Metadata> {
  const data = await read(props);
  if (!data) return { title: 'Bank not found' };
  return inventoryMetadata({
    path: `/banks/${data.bank.slug}`,
    title: `${data.bank.name} auction properties`,
    description: `Properties and assets ${data.bank.name} is auctioning: reserve prices, EMD and auction dates.`,
    results: data.results,
  });
}

export default async function BankPage(props: Props) {
  const data = await read(props);
  if (!data) notFound();
  const { bank, results, facts } = data;

  return (
    <InventoryPage
      path={`/banks/${bank.slug}`}
      breadcrumb={[{ label: 'Home', href: '/' }, { label: 'Banks', href: '/banks' }, { label: bank.name }]}
      title={`${bank.name} auctions`}
      mark={<BankLogo name={bank.name} slug={bank.slug} logoUrl={bank.logoUrl} className="size-10" />}
      scope={`from ${bank.name}`}
      results={results}
      facts={facts}
      relatedTitle="Cities"
      relatedHref={(city) => `/explore?bank=${bank.slug}&city=${city}`}
      filterHref={`/explore?bank=${bank.slug}`}
      profile={<BankProfileCards bank={bank} />}
    />
  );
}
