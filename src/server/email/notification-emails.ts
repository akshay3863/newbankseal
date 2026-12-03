import 'server-only';

import type { SavedSearchFilters } from '@/domain/account';
import type { ListingCard } from '@/domain/listing';
import { getServerEnv } from '@/lib/env';
import { formatDate, formatDateTime, formatInr } from '@/lib/format';
import { savedSearchHref } from '@/lib/saved-search-href';
import { composeBody } from './compose';
import type { EmailMessage } from './types';
import { unsubscribeLinks } from './unsubscribe';

/** Opt-in emails (06). Each can be stopped from a link in it, and from the mail provider's own button. */

interface Recipient {
  userId: string;
  email: string;
  fullName: string;
}

const absolute = (path: string) => new URL(path, getServerEnv().APP_URL).toString();

export async function auctionReminderEmail(
  to: Recipient,
  auction: {
    startsAt: Date;
    emdDeadlineAt: Date | null;
    listing: { slug: string; title: string; cityName: string; bankName: string };
  },
  now = new Date(),
): Promise<EmailMessage> {
  const { listing } = auction;
  const stop = await unsubscribeLinks(to.userId, 'auctionReminders');
  const url = absolute(`/listings/${listing.slug}`);
  const emd =
    auction.emdDeadlineAt && auction.emdDeadlineAt > now ? ` The EMD is due by ${formatDateTime(auction.emdDeadlineAt)}.` : '';

  return {
    category: 'reminder',
    to: to.email,
    subject: `Auction on ${formatDate(auction.startsAt)}: ${listing.title}`,
    unsubscribeUrl: stop.oneClick,
    ...composeBody({
      fullName: to.fullName,
      intro: `The auction for a property you saved starts on ${formatDateTime(auction.startsAt)}, India time.${emd}`,
      items: [{ title: listing.title, detail: `${listing.bankName}, ${listing.cityName}`, url }],
      action: { label: 'See the auction', url },
      outro: "Check the date and terms in the bank's own notice before you travel or pay.",
      unsubscribePage: stop.page,
    }),
  };
}

export async function savedSearchDigestEmail(
  to: Recipient,
  search: { name: string; filters: SavedSearchFilters },
  listings: readonly ListingCard[],
  total: number,
): Promise<EmailMessage> {
  const stop = await unsubscribeLinks(to.userId, 'savedSearchDigests');

  return {
    category: 'digest',
    to: to.email,
    subject: `${total === 1 ? '1 new auction' : `${total} new auctions`}: ${search.name}`,
    unsubscribeUrl: stop.oneClick,
    ...composeBody({
      fullName: to.fullName,
      intro: `New since your last email for “${search.name}”:`,
      items: listings.map((listing) => ({
        title: listing.title,
        detail: [
          `Reserve ${formatInr(listing.reservePriceInr)}`,
          listing.auctionDate ? `auction on ${formatDate(listing.auctionDate)}` : 'date to be announced',
          listing.bankName,
        ].join(', '),
        url: absolute(`/listings/${listing.slug}`),
      })),
      action: { label: 'See everything that matches', url: absolute(savedSearchHref(search.filters)) },
      outro: 'You can change this search, or how often we write, in your account.',
      unsubscribePage: stop.page,
    }),
  };
}
