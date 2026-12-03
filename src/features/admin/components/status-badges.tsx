import { Badge } from '@/components/ui/badge';
import type { AuctionStatus } from '@/domain/auction';
import { LISTING_STATUS_LABEL, type ListingStatus } from '@/domain/listing-status';

const LISTING_TONE = { DRAFT: 'neutral', PUBLISHED: 'success', CLOSED: 'brand', CANCELLED: 'danger' } as const;
const AUCTION = {
  UPCOMING: { tone: 'brand', label: 'Upcoming' },
  LIVE: { tone: 'success', label: 'Live now' },
  ENDED: { tone: 'neutral', label: 'Ended' },
  CANCELLED: { tone: 'danger', label: 'Cancelled' },
} as const;

export function ListingStatusBadge({ status }: { status: ListingStatus }) {
  return <Badge tone={LISTING_TONE[status]}>{LISTING_STATUS_LABEL[status]}</Badge>;
}

export function AuctionStatusBadge({ status }: { status: AuctionStatus }) {
  return <Badge tone={AUCTION[status].tone}>{AUCTION[status].label}</Badge>;
}
