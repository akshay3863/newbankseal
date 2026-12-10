import { Fragment } from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { ChevronRight } from 'lucide-react';
import { TrackView } from '@/components/layout/analytics';
import { Container } from '@/components/ui/container';
import { AdSlot } from '@/features/explore/components/ad-slot';
import { ExploreFilters } from '@/features/explore/components/explore-filters';
import { Pagination } from '@/components/ui/pagination';
import { ExploreSidebar } from '@/features/explore/components/explore-sidebar';
import { buildExploreHref } from '@/features/explore/lib/href';
import { ListingRow } from '@/features/explore/components/listing-row';
import { clientEnv } from '@/lib/env';
import { formatCount } from '@/lib/format';
import { readSearchParams, type SearchParams } from '@/lib/search-params';
import { exploreQuerySchema } from '@/lib/validation/listing';
import { getExplorePageData } from '@/server/services/explore-service';

export async function generateMetadata({ searchParams }: { searchParams: Promise<SearchParams> }): Promise<Metadata> {
  const query = readSearchParams(exploreQuerySchema, await searchParams);
  const unfiltered = buildExploreHref(query, {}) === '/explore';

  return {
    title: 'Bank auction properties',
    description:
      'Browse verified bank-seized and SARFAESI auction properties, vehicles and assets. Filter by city, bank, category and possession type.',
    // Every filter combination is a duplicate of something. Banks and cities have pages of
    // their own for search engines to find.
    ...(unfiltered ? { alternates: { canonical: '/explore' } } : { robots: { index: false, follow: true } }),
  };
}

/**
 * The browse surface.
 *
 * Dynamic by nature: the output depends on the query string, so there is nothing
 * stable to prerender. Every parameter is re-parsed here through `exploreQuerySchema`
 * before it reaches a query — the links that produce these URLs are ours, but the URL
 * itself is entirely visitor-controlled and is treated that way.
 */
export const dynamic = 'force-dynamic';

export default async function ExplorePage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const query = readSearchParams(exploreQuerySchema, await searchParams);

  const { results, localities, banks, categories, cityName, branchName } = await getExplorePageData(query);

  const where = [branchName ? `at ${branchName} branch` : null, cityName ? `in ${cityName}` : null].filter(Boolean).join(' ');
  const heading = `${formatCount(results.total)} Bank Auction Properties${where ? ` ${where}` : ''}`;

  const address = buildExploreHref(query, { page: 1 });

  return (
    <Container className="py-block">
      {address === '/explore' ? null : <TrackView key={address} event={query.q ? 'search' : 'filter_apply'} />}
      <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-xs">
        <Link
          href="/"
          className="inline-flex h-control-sm items-center rounded-md bg-ink-100 px-3 font-medium text-ink-600 transition-colors hover:bg-ink-200"
        >
          Home
        </Link>
        <ChevronRight aria-hidden="true" className="size-3.5 text-ink-400" />
        <span aria-current="page" className="inline-flex h-control-sm items-center rounded-md bg-ink-100 px-3 font-medium text-ink-700">
          Auction Listings
        </span>
      </nav>

      <h1 className="mt-block font-display text-h4 font-extrabold text-ink-900">{heading}</h1>

      <div className="mt-5">
        <ExploreFilters query={query} banks={banks} categories={categories} />
      </div>

      <div className="mt-block grid gap-block lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start">
        {/*
          `flex` + `gap` rather than `space-y`. The ad slot has to sit between two cards
          without becoming a card itself, which previously meant wrapping each entry in
          a `display: contents` div — and `space-y` puts its margin on that wrapper,
          which generates no box, so the margin was silently dropped and the cards
          rendered flush. `gap` spaces the laid-out children directly, so a Fragment
          carries the key and nothing has to fake being boxless.
        */}
        <div className="flex flex-col gap-3">
          {results.items.length === 0 ? (
            <EmptyState />
          ) : (
            results.items.map((listing, index) => (
              <Fragment key={listing.id}>
                <ListingRow listing={listing} />
                {/* One in-feed slot, placed mid-page as in the design. */}
                {index === 5 ? <AdSlot className="h-40" /> : null}
              </Fragment>
            ))
          )}

          <Pagination
            page={results.page}
            totalPages={results.totalPages}
            hrefFor={(page) => buildExploreHref(query, { page })}
          />
        </div>

        <ExploreSidebar
          localities={localities}
          cityName={cityName}
          query={query}
          shareUrl={`${clientEnv.NEXT_PUBLIC_APP_URL}/explore`}
        />
      </div>
    </Container>
  );
}

function EmptyState() {
  return (
    <div className="rounded-card border border-border-subtle bg-surface px-card py-section-lg text-center">
      <h2 className="text-h5 font-bold text-ink-900">No auctions match those filters</h2>
      <p className="mt-2 text-sm text-ink-500">
        Try widening your search — clear a filter, or search a different locality.
      </p>
      <Link
        href="/explore"
        className="mt-block inline-flex h-control items-center rounded-btn bg-brand-600 px-5 text-body font-medium text-white transition-colors hover:bg-brand-700"
      >
        Clear all filters
      </Link>
    </div>
  );
}
