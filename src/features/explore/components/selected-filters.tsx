import Link from 'next/link';
import { X } from 'lucide-react';
import type { BankFacet, CategoryFacet, LocationIndex } from '@/domain/listing';
import { formatInr } from '@/lib/format';
import type { ExploreQuery } from '@/lib/validation/listing';
import { buildExploreHref } from '../lib/href';

const POSSESSION: Record<NonNullable<ExploreQuery['possession']>, string> = {
  physical: 'Physical possession',
  symbolic: 'Symbolic possession',
  constructive: 'Constructive possession',
};
const TAG: Record<NonNullable<ExploreQuery['tag']>, string> = { popular: 'Popular', 'car-auction': 'Car Auction' };
const STATUS: Record<NonNullable<ExploreQuery['auctionStatus']>, string> = { UPCOMING: 'Upcoming', LIVE: 'Live now', ENDED: 'Ended' };

/** A slug for something outside the loaded facets, made readable: `bank-of-baroda` → "Bank Of Baroda". */
const titleFromSlug = (slug: string) => slug.replace(/-/g, ' ').replace(/\b\w/g, (letter) => letter.toUpperCase());

/**
 * Every filter in force, each with a link that removes it. Links, not buttons: the state
 * is the URL, so this works without JavaScript and each removal is a page a user can
 * share or go back from.
 *
 * Removing the place sets `loc=all`, or the page would put the visitor's own location
 * straight back.
 */
export function SelectedFilters({
  query,
  locations,
  banks,
  categories,
}: {
  query: ExploreQuery;
  locations: LocationIndex;
  banks: BankFacet[];
  categories: CategoryFacet[];
}) {
  const chips: Array<{ key: string; label: string; href: string }> = [];
  const add = (key: string, label: string, patch: Partial<ExploreQuery>) =>
    chips.push({ key, label, href: buildExploreHref(query, { ...patch, page: 1 }) });

  if (query.state) {
    const name = locations.states.find((state) => state.slug === query.state)?.name ?? titleFromSlug(query.state);
    add('state', name, { state: undefined, city: undefined, loc: 'all' });
  }
  if (query.city) {
    const name = locations.cities.find((city) => city.slug === query.city)?.name ?? titleFromSlug(query.city);
    add('city', name, { city: undefined, loc: query.state ? undefined : 'all' });
  }
  if (query.q) add('q', `“${query.q}”`, { q: undefined });
  if (query.category) {
    add('category', categories.find((category) => category.slug === query.category)?.name ?? titleFromSlug(query.category), {
      category: undefined,
    });
  }
  if (query.bank) {
    add('bank', banks.find((bank) => bank.slug === query.bank)?.name ?? titleFromSlug(query.bank), {
      bank: undefined,
      branch: undefined,
    });
  }
  if (query.possession) add('possession', POSSESSION[query.possession], { possession: undefined });
  if (query.tag) add('tag', TAG[query.tag], { tag: undefined });
  if (query.minReserveInr) add('min', `From ${formatInr(query.minReserveInr)}`, { minReserveInr: undefined });
  if (query.maxReserveInr) add('max', `Up to ${formatInr(query.maxReserveInr)}`, { maxReserveInr: undefined });
  if (query.auctionStatus) add('status', STATUS[query.auctionStatus], { auctionStatus: undefined });

  if (chips.length === 0) {
    return <p className="text-meta text-ink-500">Showing auctions across India.</p>;
  }

  const clearAll = buildExploreHref(
    { sort: query.sort, page: 1, perPage: query.perPage },
    { loc: 'all' },
  );

  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="text-meta font-medium text-ink-600">Selected:</span>
      <ul className="contents">
        {chips.map((chip) => (
          <li key={chip.key}>
            <Link
              href={chip.href}
              aria-label={`Remove filter: ${chip.label}`}
              className="inline-flex min-h-control-sm items-center gap-1.5 rounded-full bg-brand-50 px-3 text-meta font-medium text-brand-700 transition-colors hover:bg-brand-100"
            >
              {chip.label}
              <X aria-hidden="true" className="size-3.5" />
            </Link>
          </li>
        ))}
      </ul>
      <Link href={clearAll} className="inline-flex min-h-control-sm items-center px-1 text-meta font-medium text-ink-500 underline-offset-2 hover:text-ink-800 hover:underline">
        Clear all
      </Link>
    </div>
  );
}
