import Link from 'next/link';
import type { ReactNode } from 'react';
import { Breadcrumb, type BreadcrumbItem } from '@/components/ui/breadcrumb';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Chip } from '@/components/ui/chip';
import { Container } from '@/components/ui/container';
import { Pagination } from '@/components/ui/pagination';
import type { InventoryFacts, ListingSearchResult } from '@/domain/listing';
import { formatCount, formatDate, formatInr } from '@/lib/format';
import { breadcrumbList, JsonLd } from '@/lib/seo/structured-data';
import { ListingRow } from './listing-row';

/**
 * One bank's auctions, or one city's (07: "only if they have useful original content and
 * real inventory"). The introduction is written from the auctions themselves, so it is
 * never boilerplate with a name swapped in.
 */
export function InventoryPage({
  path,
  breadcrumb,
  title,
  mark,
  /** Completes "… open for bidding", e.g. "from State Bank of India". */
  scope,
  results,
  facts,
  relatedTitle,
  relatedHref,
  filterHref,
  profile,
}: {
  path: string;
  breadcrumb: readonly BreadcrumbItem[];
  title: string;
  mark?: ReactNode;
  scope: string;
  results: ListingSearchResult;
  facts: InventoryFacts;
  relatedTitle: string;
  relatedHref: (slug: string) => string;
  filterHref: string;
  /** Who the bank or city is, between the introduction and the auctions. */
  profile?: ReactNode;
}) {
  return (
    <Container className="py-block">
      <JsonLd data={breadcrumbList(breadcrumb, path)} />
      <Breadcrumb items={breadcrumb} />

      <header className="mt-block flex flex-wrap items-start justify-between gap-gap">
        <div className="max-w-2xl">
          <h1 className="flex items-center gap-3 font-display text-h3 font-extrabold text-ink-900">
            {mark}
            {title}
          </h1>
          <p className="mt-3 text-body text-ink-600">{describe(results.total, scope, facts)}</p>
        </div>
        {results.total > 0 ? (
          <Button asChild variant="outline">
            <Link href={filterHref}>Filter these</Link>
          </Button>
        ) : null}
      </header>

      {profile}

      {facts.related.length > 1 ? (
        <Card role="region" aria-labelledby="related-heading" className="mt-block p-card">
          <h2 id="related-heading" className="text-sm font-semibold text-ink-900">
            {relatedTitle}
          </h2>
          <ul className="mt-3 flex flex-wrap gap-2">
            {facts.related.map((item) => (
              <li key={item.slug}>
                <Chip href={relatedHref(item.slug)}>
                  {item.name} <span>({formatCount(item.listingCount)})</span>
                </Chip>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}

      <div className="mt-block space-y-3">
        {results.items.map((listing) => (
          <ListingRow key={listing.id} listing={listing} />
        ))}
        {results.total === 0 ? (
          <Button asChild>
            <Link href="/explore">See all auctions</Link>
          </Button>
        ) : null}
        <Pagination
          page={results.page}
          totalPages={results.totalPages}
          hrefFor={(page) => (page === 1 ? path : `${path}?page=${page}`)}
        />
      </div>
    </Container>
  );
}

function describe(total: number, scope: string, facts: InventoryFacts): string {
  if (total === 0 || facts.minReserveInr === null || facts.maxReserveInr === null) {
    return `No auctions ${scope} are open for bidding at the moment.`;
  }
  const count = total === 1 ? `One auction ${scope} is` : `${formatCount(total)} auctions ${scope} are`;
  const prices =
    facts.minReserveInr === facts.maxReserveInr
      ? `with a reserve price of ${formatInr(facts.minReserveInr)}`
      : `with reserve prices from ${formatInr(facts.minReserveInr)} to ${formatInr(facts.maxReserveInr)}`;
  const next = facts.nextAuctionAt ? ` The next one is on ${formatDate(facts.nextAuctionAt)}.` : '';
  return `${count} open for bidding, ${prices}.${next}`;
}
