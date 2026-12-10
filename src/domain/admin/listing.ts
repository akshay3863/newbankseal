import { selectDisplayAuction, type AuctionEvent, type AuctionStatus } from '@/domain/auction';
import type { AssetType, PossessionType, SaleType } from '@/domain/listing';
import { ASSET_PROFILES, type ListingAttributes } from '@/domain/listing-attributes';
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

/**
 * What a listing can go live without, but should not: each leaves a section of the
 * public page empty. Shown beside the publish blockers as a checklist; never enforced,
 * because the bank's notice does not always give these.
 */
export type ListingGap = 'images' | 'location' | 'locality' | 'pincode' | 'area' | 'details' | 'borrower';

/** Label, and the id of the section of the edit page that fills it. */
export const LISTING_GAP: Record<ListingGap, { label: string; section: string }> = {
  images: { label: 'Add photographs. The page shows no gallery without them.', section: 'listing-images' },
  location: { label: 'Pick the location on the map. The page shows no map without it.', section: 'listing-location' },
  locality: { label: 'Give the locality.', section: 'listing-address' },
  pincode: { label: 'Give the PIN code.', section: 'listing-address' },
  area: { label: 'Give the area as the notice quotes it.', section: 'listing-address' },
  details: { label: 'Fill in the asset details.', section: 'listing-details' },
  borrower: { label: "Give the borrower's name from the notice.", section: 'listing-address' },
};

export function findListingGaps(listing: {
  assetType: AssetType;
  imageCount: number;
  latitude: number | null;
  locality: string | null;
  pincode: string | null;
  areaValue: number | null;
  attributes: ListingAttributes;
  borrowerName: string | null;
}): ListingGap[] {
  const profile = ASSET_PROFILES[listing.assetType];
  const gaps: ListingGap[] = [];
  if (listing.imageCount === 0) gaps.push('images');
  if (listing.latitude === null) gaps.push('location');
  if (!listing.locality) gaps.push('locality');
  if (!listing.pincode) gaps.push('pincode');
  if (profile.usesArea && listing.areaValue === null) gaps.push('area');
  if (profile.fields.some((field) => listing.attributes[field.key] === undefined)) gaps.push('details');
  if (!listing.borrowerName) gaps.push('borrower');
  return gaps;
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
  /** One of `bankId`'s branches, or null when the notice names none. */
  branchId: string | null;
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
  /** As stored, already rounded to locality precision. */
  latitude: number | null;
  longitude: number | null;
  /** Only the keys that fit `assetType` (`readListingAttributes`). */
  attributes: ListingAttributes;

  /** Oldest first — the order they happened. */
  auctions: AdminAuctionEvent[];
  /** The event public pages show (`selectDisplayAuction`), or null. */
  displayAuctionId: string | null;
  images: AdminListingImage[];
  publishBlockers: PublishBlocker[];
  /** Recommended, not required: see `ListingGap`. */
  gaps: ListingGap[];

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
