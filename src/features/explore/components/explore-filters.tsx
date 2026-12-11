import Link from 'next/link';
import { ChevronDown, Search, SlidersHorizontal } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import type { BankFacet, CategoryFacet, LocationIndex } from '@/domain/listing';
import { cn } from '@/lib/cn';
import type { ExploreQuery } from '@/lib/validation/listing';
import { buildExploreHref } from '../lib/href';
import { FacetSelect, SortSelect } from './filter-selects';
import { FilterField, LocationSelects, UseMyLocation } from './location-filter';
import { SelectedFilters } from './selected-filters';

/**
 * The browse page's filters, in three bands:
 *
 *  1. One panel holding the search form: the text search and its button, then State,
 *     City, Category and Bank side by side (two by two on a phone), the location
 *     shortcut, and the price and auction-status extras behind a toggle.
 *  2. Quick filters and the sort. On a phone the pills scroll sideways in one row rather
 *     than wrapping into three, and the sort comes first because it is used more.
 *  3. What is selected, each removable.
 *
 * The pills and chips are links and the panel is a plain `GET` form pointed back at this
 * page, so the whole browse state lives in the URL — shareable, bookmarkable, back-button
 * correct and crawlable. Only the dropdowns need JavaScript, and they are the shared
 * Radix `Select` rather than bespoke listboxes.
 */
const PILLS: ReadonlyArray<{ key: string; label: string; patch: Partial<ExploreQuery> }> = [
  { key: 'popular', label: 'Popular', patch: { tag: 'popular' } },
  { key: 'car-auction', label: 'Car Auction', patch: { tag: 'car-auction' } },
  { key: 'physical', label: 'Physical', patch: { possession: 'physical' } },
  { key: 'symbolic', label: 'Symbolic', patch: { possession: 'symbolic' } },
];

export function ExploreFilters({
  query,
  banks,
  categories,
  locations,
}: {
  query: ExploreQuery;
  banks: BankFacet[];
  categories: CategoryFacet[];
  locations: LocationIndex;
}) {
  const activePill = PILLS.find((pill) =>
    pill.patch.tag ? query.tag === pill.patch.tag : query.possession === pill.patch.possession,
  );
  const extrasOpen = Boolean(query.minReserveInr ?? query.maxReserveInr ?? query.auctionStatus);

  return (
    <div className="space-y-4">
      <Card className="p-card">
        <form action="/explore" method="get" role="search" className="space-y-3">
          {/* Filters set outside the panel have to survive a search submit. */}
          {query.tag ? <input type="hidden" name="tag" value={query.tag} /> : null}
          {query.possession ? <input type="hidden" name="possession" value={query.possession} /> : null}
          {/* Only matches while the bank is unchanged; under another bank the search ignores it. */}
          {query.bank && query.branch ? <input type="hidden" name="branch" value={query.branch} /> : null}
          {query.sort !== 'newest' ? <input type="hidden" name="sort" value={query.sort} /> : null}

          <div className="flex gap-2.5">
            <div className="relative min-w-0 flex-1">
              <label htmlFor="explore-q" className="sr-only">
                Search location
              </label>
              <Search
                aria-hidden="true"
                className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-ink-400"
              />
              <input
                id="explore-q"
                name="q"
                type="search"
                defaultValue={query.q ?? ''}
                // Bounded here as well as server-side, so a pathological URL is stopped
                // at the source rather than on submit.
                maxLength={120}
                placeholder="Search locality or city"
                className="h-control w-full rounded-lg border border-border-subtle bg-surface pr-3.5 pl-10 text-sm text-ink-900 placeholder:text-ink-400 focus:border-brand-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/20"
              />
            </div>
            <Button type="submit" className="shrink-0 px-6">
              Search
            </Button>
          </div>

          <div className="grid grid-cols-2 gap-x-2.5 gap-y-3 lg:grid-cols-4">
            <LocationSelects key={`${query.state ?? ''}|${query.city ?? ''}`} query={query} locations={locations} />
            <FilterField label="Category">
              <FacetSelect
                name="category"
                label="Filter by category"
                placeholder="All categories"
                value={query.category}
                options={categories.map((category) => ({ value: category.slug, label: category.name }))}
                className="w-full sm:w-full"
              />
            </FilterField>
            <FilterField label="Bank">
              <FacetSelect
                name="bank"
                label="Filter by bank"
                placeholder="All banks"
                value={query.bank}
                options={banks.map((bank) => ({ value: bank.slug, label: bank.name }))}
                className="w-full sm:w-full"
              />
            </FilterField>
          </div>

          {/* A plain button: it navigates by itself and never submits the form. */}
          <UseMyLocation query={query} />

          <details className="group border-t border-border-subtle pt-2" open={extrasOpen}>
            <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-x-4 gap-y-1 [&::-webkit-details-marker]:hidden">
              <span className="inline-flex min-h-control-sm items-center gap-2 text-meta font-medium text-ink-700 hover:text-brand-600">
                <SlidersHorizontal aria-hidden="true" className="size-4" />
                Price and auction status
                <ChevronDown aria-hidden="true" className="size-4 transition-transform group-open:rotate-180" />
              </span>
            </summary>
            <div className="mt-3 grid gap-2.5 sm:grid-cols-3">
              <FilterField label="Minimum price">
                <RupeeInput name="minReserveInr" label="Minimum reserve price" placeholder="Any" value={query.minReserveInr} />
              </FilterField>
              <FilterField label="Maximum price">
                <RupeeInput name="maxReserveInr" label="Maximum reserve price" placeholder="Any" value={query.maxReserveInr} />
              </FilterField>
              <FilterField label="Auction status">
                <FacetSelect
                  name="auctionStatus"
                  label="Filter by auction status"
                  placeholder="Upcoming and live"
                  value={query.auctionStatus?.toLowerCase()}
                  options={[
                    { value: 'upcoming', label: 'Upcoming' },
                    { value: 'live', label: 'Live now' },
                    { value: 'ended', label: 'Ended' },
                  ]}
                  className="w-full sm:w-full"
                />
              </FilterField>
            </div>
          </details>
        </form>
      </Card>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="sm:order-last">
          <SortSelect query={query} />
        </div>

        <ul aria-label="Quick filters" className="no-scrollbar -mx-gutter flex gap-2 overflow-x-auto px-gutter sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0">
          {PILLS.map((pill) => {
            const active = activePill?.key === pill.key;
            return (
              <li key={pill.key} className="shrink-0">
                <Link
                  // Clicking an active pill clears it, which is what people expect of a toggle.
                  href={buildExploreHref(query, {
                    tag: undefined,
                    possession: undefined,
                    page: 1,
                    ...(active ? {} : pill.patch),
                  })}
                  aria-pressed={active}
                  className={cn(
                    'inline-flex h-control items-center rounded-full border px-4 text-meta font-medium whitespace-nowrap transition-colors',
                    active
                      ? 'border-brand-600 bg-brand-600 text-white'
                      : 'border-border-subtle bg-surface text-ink-700 hover:border-brand-200 hover:bg-brand-50',
                  )}
                >
                  {pill.label}
                </Link>
              </li>
            );
          })}
        </ul>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <SelectedFilters query={query} locations={locations} banks={banks} categories={categories} />
        {canSaveSearch(query) ? (
          <Link
            href={buildExploreHref(query, { page: 1, sort: 'newest', tag: undefined, auctionStatus: undefined }).replace(
              '/explore',
              '/account/saved-searches',
            )}
            className="inline-flex min-h-control-sm items-center text-meta font-medium text-brand-600 hover:underline"
          >
            Save this search
          </Link>
        ) : null}
      </div>
    </div>
  );
}

/** A search needs at least one of these to be worth an alert (`savedSearchFiltersSchema`). */
function canSaveSearch(query: ExploreQuery): boolean {
  return Boolean(
    query.q || query.city || query.state || query.bank || query.category || query.possession || query.minReserveInr || query.maxReserveInr,
  );
}

function RupeeInput({ name, label, placeholder, value }: { name: string; label: string; placeholder: string; value?: number }) {
  return (
    <div className="relative">
      <span aria-hidden="true" className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-sm text-ink-400">
        ₹
      </span>
      <input
        name={name}
        type="number"
        min={0}
        step={1}
        inputMode="numeric"
        aria-label={label}
        placeholder={placeholder}
        defaultValue={value}
        className="h-control w-full rounded-lg border border-border-subtle bg-surface pr-3.5 pl-8 text-sm text-ink-900 placeholder:text-ink-400 focus:border-brand-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/20"
      />
    </div>
  );
}
