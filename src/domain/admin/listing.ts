import { selectDisplayAuction, type AuctionEvent, type AuctionStatus } from '@/domain/auction';
import type { AssetType, PossessionType, SaleType } from '@/domain/listing';
import type { ListingStatus } from '@/domain/listing-status';

/**
 * Admin-only listing contracts (ADR D12). ESLint keeps public pages, public features and
 * public APIs from importing anything here: these shapes carry fields — the borrower's
 * name, drafts, cancelled events, who changed what — that no public surface may show.
 *
 * Money is whole rupees and times are ISO-8601 UTC, as in every contract (D5, D6). Forms
 * show and take IST wall-clock values; `toIstInputValue` and the admin schemas in
 * `@/lib/validation/admin-listing` convert at the edge.
 */

/** A row of the admin listings table. Every listing, whatever its status. */
export interface AdminListingRow {
  id: string;
  slug: string;
  referenceNo: string;
  title: string;
  status: ListingStatus;
  cityName: string;
  state: string;
  bankName: string;
  /** From the display auction; null while the listing has no auction event. */
  reservePriceInr: number | null;
  auctionStatus: AuctionStatus | null;
  auctionStartsAt: string | null;
  /** Whether the display auction links the bank's notice — publishing needs one (D9). */
  hasNotice: boolean;
  imageCount: number;
  isFeatured: boolean;
  updatedAt: string;
  publishedAt: string | null;
}

/** One auction event as the admin sees it: the public event plus what only an admin needs. */
export interface AdminAuctionEvent extends AuctionEvent {
  bankId: string;
  cancelledAt: string | null;
  /**
   * True once the auction has started (or was cancelled). Its terms are then history:
   * reserve, EMD, increment, bank and dates can no longer change, and a re-offer is a new
   * event (02: "do not overwrite prior events"). Provenance stays correctable.
   */
  termsLocked: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface AdminListingImage {
  id: string;
  url: string;
  alt: string | null;
  position: number;
  width: number | null;
  height: number | null;
  cloudinaryPublicId: string | null;
}

/**
 * Why a listing cannot be published yet. The form shows these next to the Publish
 * button; the service refuses the transition with the same list.
 */
export type PublishBlocker = 'description_missing' | 'auction_missing' | 'notice_missing';

export const PUBLISH_BLOCKER_LABEL: Record<PublishBlocker, string> = {
  description_missing: 'Add a description.',
  auction_missing: 'Add an auction event that is not cancelled.',
  notice_missing: "Link the bank's auction notice on the current auction event.",
};

/**
 * What stands between a listing and publishing (ADR D7, D9). Shared by the service, which
 * refuses the transition, and the form, which shows the list before anyone clicks.
 *
 * The auction checked is the one a visitor would see (`selectDisplayAuction`): a listing
 * whose newest event is cancelled would go live advertising a cancelled sale, and one
 * whose shown event lacks the bank's notice would make claims nobody can check.
 */
export function findPublishBlockers(
  listing: { description: string | null },
  events: readonly Pick<AuctionEvent, 'status' | 'startsAt' | 'source'>[],
): PublishBlocker[] {
  const blockers: PublishBlocker[] = [];
  if (!listing.description?.trim()) blockers.push('description_missing');

  const shown = selectDisplayAuction(events);
  if (!shown || shown.status === 'CANCELLED') blockers.push('auction_missing');
  else if (!shown.source) blockers.push('notice_missing');

  return blockers;
}

/** Everything the edit form needs. */
export interface AdminListingDetail {
  id: string;
  slug: string;
  /** True after first publish: the slug then changes only deliberately, leaving a 301 (D4). */
  slugFrozen: boolean;
  /** Old slugs that redirect here. */
  previousSlugs: string[];
  referenceNo: string;
  status: ListingStatus;

  title: string;
  description: string | null;
  assetType: AssetType;
  saleType: SaleType;
  possessionType: PossessionType;
  categoryId: string | null;
  bankId: string;
  cityId: string;
  cityName: string;
  state: string;
  addressLine: string | null;
  locality: string | null;
  pincode: string | null;
  areaValue: number | null;
  areaUnit: AreaUnit | null;
  buildingName: string | null;
  /** Personal data. Shown to the admin, never logged, never in an audit row. */
  borrowerName: string | null;
  isFeatured: boolean;

  /** Oldest first — the order they happened. */
  auctions: AdminAuctionEvent[];
  /** The event public pages show (`selectDisplayAuction`), or null. */
  displayAuctionId: string | null;
  images: AdminListingImage[];
  publishBlockers: PublishBlocker[];

  createdAt: string;
  updatedAt: string;
  publishedAt: string | null;
}

export type AreaUnit = 'sqft' | 'sqyd' | 'sqm' | 'acre' | 'hectare';

/**
 * Dashboard counts (04: "only real DB values"). Deleted listings are excluded. The
 * auction breakdown covers published listings only, by their display auction — what a
 * visitor sees — and `NONE` counts any published listing without an event.
 */
export interface AdminListingStats {
  byStatus: Record<ListingStatus, number>;
  publishedByAuctionStatus: Record<AuctionStatus | 'NONE', number>;
}

/** Admin table filters, validated by `adminListingQuerySchema`. */
export interface AdminListingFilters {
  q?: string;
  status?: ListingStatus;
  auctionStatus?: AuctionStatus;
  bank?: string;
  city?: string;
  sort: AdminListingSort;
  page: number;
  perPage: number;
}

export type AdminListingSort = 'updated_desc' | 'created_desc' | 'starts_asc' | 'title_asc';
