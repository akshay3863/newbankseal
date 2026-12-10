import Link from 'next/link';
import { Card } from '@/components/ui/card';
import { ShareCard } from '@/components/ui/share-links';
import type { LocalityFacet } from '@/domain/listing';
import type { ExploreQuery } from '@/lib/validation/listing';
import { buildExploreHref } from '../lib/href';
import { AdSlot } from './ad-slot';

/** Share, locality navigation and an ad slot — the right-hand rail from the design. */
export function ExploreSidebar({
  localities,
  cityName,
  query,
  shareUrl,
}: {
  localities: LocalityFacet[];
  cityName: string | null;
  query: ExploreQuery;
  shareUrl: string;
}) {
  return (
    <aside className="space-y-4">
      <ShareCard url={shareUrl} headingClassName="text-body font-extrabold" />

      {localities.length > 0 ? (
        <Card className="p-card">
          <h2 className="text-body font-extrabold text-ink-900">
            Top Localities in {cityName ?? 'These'} Auctions
          </h2>

          <ul className="mt-4 space-y-2">
            {localities.map((locality) => (
              <li key={locality.locality}>
                <Link
                  href={buildExploreHref(query, { q: locality.locality, page: 1 })}
                  className="flex items-center justify-between gap-3 rounded-lg bg-ink-50 px-4 py-3 text-sm text-ink-700 transition-colors hover:bg-brand-50 hover:text-brand-700"
                >
                  <span className="truncate">
                    {locality.locality}, {locality.cityName}
                  </span>
                  <span className="shrink-0 text-2xs tabular-nums text-ink-400">({locality.listingCount})</span>
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}

      <AdSlot className="h-52" />
    </aside>
  );
}
