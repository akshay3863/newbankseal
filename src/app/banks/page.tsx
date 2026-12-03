import type { Metadata } from 'next';
import Link from 'next/link';
import { BankLogo } from '@/components/ui/bank-logo';
import { Breadcrumb } from '@/components/ui/breadcrumb';
import { Card } from '@/components/ui/card';
import { Container } from '@/components/ui/container';
import { formatCount } from '@/lib/format';
import { getBanks } from '@/server/services/catalog-service';

export const metadata: Metadata = {
  title: 'Banks with auctions',
  description: 'Banks auctioning properties, vehicles and assets across India, and how many each has open for bidding.',
  alternates: { canonical: '/banks' },
};

export const dynamic = 'force-dynamic';

export default async function BanksPage() {
  const banks = await getBanks();

  return (
    <Container className="py-block">
      <Breadcrumb items={[{ label: 'Home', href: '/' }, { label: 'Banks' }]} />
      <h1 className="mt-block font-display text-h3 font-extrabold text-ink-900">Banks with auctions</h1>
      <ul className="mt-block grid gap-gap sm:grid-cols-2 lg:grid-cols-3">
        {banks.map((bank) => (
          <li key={bank.slug}>
            <Link href={`/banks/${bank.slug}`} className="block rounded-card">
              <Card className="flex items-center gap-3 p-card transition-shadow hover:shadow-lift">
                <BankLogo name={bank.name} slug={bank.slug} logoUrl={bank.logoUrl} className="size-10" />
                <span className="min-w-0">
                  <span className="block truncate text-sm font-semibold text-ink-900">{bank.name}</span>
                  <span className="text-sm text-ink-500">
                    {bank.listingCount === 0 ? 'No open auctions' : `${formatCount(bank.listingCount)} open`}
                  </span>
                </span>
              </Card>
            </Link>
          </li>
        ))}
      </ul>
    </Container>
  );
}
