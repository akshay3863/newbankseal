import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import type { AuctionStatus } from '@/domain/auction';
import type { ListingDetail } from '@/domain/listing';
import { formatDate, formatDateTime, formatInr } from '@/lib/format';

const STATUS: Record<AuctionStatus, { label: string; tone: 'brand' | 'success' | 'neutral' | 'danger' }> = {
  UPCOMING: { label: 'Upcoming', tone: 'brand' },
  LIVE: { label: 'Live now', tone: 'success' },
  // Never "sold": the clock running out says nothing about whether anyone bought it.
  ENDED: { label: 'Auction ended', tone: 'neutral' },
  CANCELLED: { label: 'Cancelled by the bank', tone: 'danger' },
};

/**
 * What the auction is, where its facts come from, and how earlier ones went (08: "show
 * source link, last-verified date, and disclosure that bank notice is authoritative").
 */
export function NoticeCard({ listing }: { listing: ListingDetail }) {
  const { auction } = listing;
  if (!auction) return null;
  const earlier = listing.auctionHistory.filter((event) => event.id !== auction.id);
  const { source } = auction;

  return (
    <Card className="p-card">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-h5 font-bold text-ink-900">Auction notice</h2>
        <Badge tone={STATUS[auction.status].tone} size="md">
          {STATUS[auction.status].label}
        </Badge>
      </div>

      <p className="mt-3 text-sm leading-relaxed text-ink-600">
        The bank&apos;s own notice is authoritative. Check it before you pay the EMD or place a bid.
        {source?.lastVerifiedAt ? ` We last checked these details on ${formatDate(source.lastVerifiedAt)}.` : ''}
      </p>
      {auction.publicContact ? <p className="mt-2 text-sm text-ink-600">Contact in the notice: {auction.publicContact}</p> : null}

      {source ? (
        <Button asChild variant="soft" className="mt-4">
          <a href={source.noticeUrl} target="_blank" rel="noopener noreferrer" data-track="source_notice_click" data-track-listing={listing.slug}>
            Read the bank&apos;s notice
          </a>
        </Button>
      ) : null}

      {earlier.length > 0 ? (
        <>
          <h3 className="mt-5 text-sm font-semibold text-ink-900">Earlier auctions</h3>
          <ul className="mt-2 space-y-1.5 text-sm text-ink-600">
            {earlier.map((event) => (
              <li key={event.id}>
                {event.startsAt ? formatDateTime(event.startsAt) : 'Date not announced'} · Reserve {formatInr(event.reservePriceInr)} ·{' '}
                {STATUS[event.status].label}
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </Card>
  );
}
