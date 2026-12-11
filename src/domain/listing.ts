/**
 * Data-transfer types shared by the server and the browser.
 *
 * These are deliberately narrower than the database rows: no internal ids beyond the
 * public slug, no ownership columns, no draft-only fields. A repository must map a row
 * into one of these before it can cross into a component, which makes over-fetching a
 * visible mistake rather than a silent leak.
 *
 * Money crosses the boundary as a plain number of rupees — `bigint` is not JSON
 * serialisable and paise precision is not needed for display.
 */

import type { PaginatedResult } from './api';
import type { AuctionEvent, AuctionStatus } from './auction';
import type { FileLink } from './job';
import type { ListingAttributes } from './listing-attributes';
import type { RichNode } from './rich-text';

export type AssetType = 'residential' | 'commercial' | 'industrial' | 'vehicle' | 'machinery' | 'gold' | 'land';

export type SaleType = 'sarfaesi' | 'liquidation' | 'drt' | 'private_treaty';

export type PossessionType = 'physical' | 'symbolic' | 'constructive';

export interface ListingCard {
  id: string;
  slug: string;
  title: string;
  /** Pre-composed "Locality, City, State" line. */
  locationLabel: string;
  bankName: string;
  assetType: AssetType;
  saleType: SaleType;
  reservePriceInr: number;
  emdAmountInr: number;
  areaSqft: number | null;
  auctionDate: string | null;
  imageUrl: string | null;
  imageAlt: string;
  isFeatured: boolean;
  /** Percentage below a previous reserve price, when the bank has revised it down. */
  priceDropPercent: number | null;
  possessionType: PossessionType;
  isReauction: boolean;
  /** Prior reserve price in rupees. Only set when the bank revised it downward. */
  previousReservePriceInr: number | null;
  /** Number of photographs on the lot, so the card can advertise a gallery. */
  photoCount: number;
  bankLogoUrl: string | null;
  /**
   * State of the listing's display auction (`selectDisplayAuction`), derived from its
   * schedule at read time. The money and date fields above describe that same event.
   * Null only in development fallback data that predates auction events.
   */
  auctionStatus: AuctionStatus | null;
}

/**
 * A listing the signed-in user saved (`watchlist_items`, ADR D2). Only publicly listed
 * listings appear: if one is unpublished after being saved it drops out of the list
 * rather than leaking a draft through someone's bookmarks. Ended auctions stay, so the
 * user can see how a lot they were following turned out.
 */
export interface SavedListingCard extends ListingCard {
  /** ISO-8601 UTC. */
  savedAt: string;
}

/** One page of search results plus what the UI needs to render pagination. */
export type ListingSearchResult = PaginatedResult<ListingCard>;

export type ListingSort = 'newest' | 'featured' | 'price_asc' | 'price_desc' | 'soonest';

/**
 * Public browse filters — 01's `PropertyFilters`: the full parameter set behind
 * `GET /api/listings` and `/explore` (02). Every filter narrows *within* `publicScope()`;
 * no combination can widen what a visitor may see.
 *
 * `ExploreQuery` (`src/lib/validation/listing.ts`) implements the subset the browse page
 * supports today. The Data workstream extends that schema to this contract.
 */
export interface ListingFilters {
  q?: string;
  /** City slug. */
  city?: string;
  /** State slug, e.g. `maharashtra`. */
  state?: string;
  /** Bank slug. */
  bank?: string;
  /** Branch slug, within `bank`. */
  branch?: string;
  /** Category slug — 02's `type`. */
  category?: string;
  possession?: PossessionType;
  /** Reserve price bounds in whole rupees, inclusive — 02's `minPrice` / `maxPrice`. */
  minReserveInr?: number;
  maxReserveInr?: number;
  /** 02's `status`. CANCELLED is never offered as a public filter. */
  auctionStatus?: Exclude<AuctionStatus, 'CANCELLED'>;
  sort: ListingSort;
  page: number;
  perPage: number;
}

/** A locality within a city, for the "Top Localities" rail. */
export interface LocalityFacet {
  locality: string;
  citySlug: string;
  cityName: string;
  listingCount: number;
}

export const POSSESSION_LABEL: Record<PossessionType, string> = {
  physical: 'Physical Possession',
  symbolic: 'Symbolic Possession',
  constructive: 'Constructive Possession',
};

export interface CityFacet {
  slug: string;
  name: string;
  state: string;
  listingCount: number;
}

/** Open auctions across the site, and the banks running them. */
export interface SiteFigures {
  listings: number;
  banks: number;
}

/** What a bank or city page says about its auctions, beyond listing them. */
export interface InventoryFacts {
  minReserveInr: number | null;
  maxReserveInr: number | null;
  /** ISO-8601 UTC. Null when none has a date yet. */
  nextAuctionAt: string | null;
  /** The cities a bank is selling in, or the banks selling in a city. Busiest first. */
  related: Array<{ slug: string; name: string; listingCount: number }>;
}

/**
 * Marks seeded listings (ADR §6). Search engines are kept away from them, so demonstration
 * data on a public site is never presented as a real auction.
 */
export const DEMO_REFERENCE_PREFIX = 'DEMO-';

/** Listings per state, for the homepage coverage map. `name` matches the map's state names. */
export interface StateFacet {
  name: string;
  listingCount: number;
}

/**
 * `GET /api/locations`: the reference data behind the state and city filters. Only
 * places with public inventory are listed, so no filter option leads to an empty page.
 */
export interface LocationIndex {
  states: Array<StateFacet & { slug: string }>;
  cities: CityFacet[];
}

/**
 * India's states and union territories, exactly as the homepage coverage map names them
 * (`src/features/home/india-states.json`). A city's `state` must be one of these: the
 * state filter and the map both group by this name, so "Maharashtra" and "Maharastra"
 * would otherwise become two states. A test keeps this list and the map in step.
 */
export const INDIAN_STATES = [
  'Andaman and Nicobar',
  'Andhra Pradesh',
  'Arunachal Pradesh',
  'Assam',
  'Bihar',
  'Chandigarh',
  'Chhattisgarh',
  'Dadra and Nagar Haveli and Daman and Diu',
  'Delhi',
  'Goa',
  'Gujarat',
  'Haryana',
  'Himachal Pradesh',
  'Jammu and Kashmir',
  'Jharkhand',
  'Karnataka',
  'Kerala',
  'Ladakh',
  'Lakshadweep',
  'Madhya Pradesh',
  'Maharashtra',
  'Manipur',
  'Meghalaya',
  'Mizoram',
  'Nagaland',
  'Odisha',
  'Puducherry',
  'Punjab',
  'Rajasthan',
  'Sikkim',
  'Tamil Nadu',
  'Telangana',
  'Tripura',
  'Uttar Pradesh',
  'Uttarakhand',
  'West Bengal',
] as const;

export type IndianState = (typeof INDIAN_STATES)[number];

/**
 * `Tamil Nadu` → `tamil-nadu`. The `state` filter's value. Must match `stateSlug` in the
 * listing repository's SQL; the catalog repository test holds the two together.
 */
export function stateSlug(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export interface BankFacet {
  slug: string;
  name: string;
  shortName: string | null;
  listingCount: number;
  /** Bank mark. Null until real logo assets are supplied; the UI falls back to a monogram. */
  logoUrl: string | null;
}

export interface CategoryFacet {
  slug: string;
  name: string;
  iconKey: string;
  listingCount: number;
  /** Drives how the category dropdown groups its options. */
  assetType: AssetType;
}

export interface Article extends ArticleCard {
  content: RichNode | null;
  /** A PDF to download. */
  attachment: FileLink | null;
  seoTitle: string | null;
  seoDescription: string | null;
  isDemo: boolean;
  updatedAt: string;
}

/** Case studies are articles too, kept in their own section of the site. */
export const ARTICLE_SECTION = {
  article: { label: 'News and guides', path: '/blog' },
  case_study: { label: 'Case studies', path: '/case-studies' },
} as const;
export type ArticleKind = keyof typeof ARTICLE_SECTION;

export interface ArticleCard {
  kind: ArticleKind;
  slug: string;
  title: string;
  excerpt: string | null;
  coverImageUrl: string | null;
  readMinutes: number;
  publishedAt: string | null;
}

export const SALE_TYPE_LABEL: Record<SaleType, string> = {
  sarfaesi: 'SARFAESI',
  liquidation: 'Liquidation',
  drt: 'DRT',
  private_treaty: 'Private Treaty',
};

export const ASSET_TYPE_LABEL: Record<AssetType, string> = {
  residential: 'Residential',
  commercial: 'Commercial',
  industrial: 'Industrial',
  vehicle: 'Vehicle',
  machinery: 'Plant & Machinery',
  gold: 'Gold',
  land: 'Land',
};

/**
 * A field the viewer may not be entitled to see.
 *
 * Modelled as a discriminated union rather than a nullable string so that "locked" and
 * "genuinely empty" can't be confused, and so a locked field carries no value at all.
 * The detail page blurs these in the UI — but the blur is decoration; the guarantee is
 * that the server never puts the value in the payload for an unentitled viewer.
 */
export type GatedField =
  | { locked: true }
  | { locked: false; value: string | null };

export interface GatedContact {
  locked: boolean;
  name: string | null;
  phone: string | null;
  email: string | null;
}

export interface ListingImageItem {
  url: string;
  alt: string;
}

/** One reading in the listing's risk summary. */
export interface ListingSignal {
  tone: 'positive' | 'caution' | 'negative';
  text: string;
}

/** The full detail view. Strictly wider than `ListingCard`, and never used in lists. */
export interface ListingDetail {
  id: string;
  slug: string;
  referenceNo: string;
  title: string;
  description: string | null;

  assetType: AssetType;
  saleType: SaleType;
  possessionType: PossessionType;

  bankName: string;
  bankSlug: string;
  bankLogoUrl: string | null;

  cityName: string;
  cityState: string;
  citySlug: string;
  locality: string | null;
  buildingName: string | null;

  propertyTypeLabel: string;
  /** Area exactly as the auction notice quotes it, e.g. "144.093 Sq Yards". */
  areaLabel: string | null;
  areaSqft: number | null;
  /**
   * Details that depend on the asset type (`ASSET_PROFILES`), already reduced to the keys
   * that fit `assetType`. Public: nothing declared there identifies the exact asset.
   */
  attributes: ListingAttributes;

  reservePriceInr: number;
  emdAmountInr: number;
  bidIncrementInr: number | null;

  emdDueAt: string | null;
  auctionStartsAt: string | null;
  auctionEndsAt: string | null;

  images: ListingImageItem[];
  isReauction: boolean;
  previousReservePriceInr: number | null;
  priceDropPercent: number | null;

  /**
   * Approximate coordinates for the map, at locality rather than building precision —
   * the exact address is gated, so a doorstep-accurate pin would leak it.
   */
  latitude: number | null;
  longitude: number | null;
  nearbyPlaces: NearbyPlace[];

  /**
   * The event the page leads with (`selectDisplayAuction`): the live one, else the next
   * upcoming one, else the most recent. The flat money and date fields above mirror it,
   * so existing components keep working; new UI should read this instead.
   */
  auction: AuctionEvent | null;
  /**
   * Every event on the listing, newest first, including cancelled ones — a buyer weighing
   * a re-auction wants to see how the reserve moved. Never rewritten (ADR D8).
   */
  auctionHistory: AuctionEvent[];

  /** Gated behind entitlement — see `GatedField`. */
  borrowerName: GatedField;
  fullAddress: GatedField;
  bankContact: GatedContact;
  auctionFileUrl: GatedField;
}

export const POSSESSION_DETAIL_LABEL: Record<PossessionType, string> = {
  physical: 'PHYSICAL',
  symbolic: 'SYMBOLIC',
  constructive: 'CONSTRUCTIVE',
};

export const AREA_UNIT_LABEL: Record<string, string> = {
  sqft: 'Sq Ft',
  sqyd: 'Sq Yards',
  sqm: 'Sq Metres',
  acre: 'Acres',
  hectare: 'Hectares',
};

export type NearbyCategory = 'connectivity' | 'hospital' | 'school' | 'restaurant' | 'banking';

export interface NearbyPlace {
  id: string;
  category: NearbyCategory;
  name: string;
  distanceKm: number;
  latitude: number | null;
  longitude: number | null;
}

export const NEARBY_CATEGORY_LABEL: Record<NearbyCategory, string> = {
  connectivity: 'Connectivity',
  hospital: 'Hospital',
  school: 'School',
  restaurant: 'Restaurant',
  banking: 'Banking',
};

/** Tab order on the detail page. */
export const NEARBY_CATEGORY_ORDER: readonly NearbyCategory[] = [
  'connectivity',
  'hospital',
  'school',
  'restaurant',
  'banking',
];

/**
 * Where a visitor's "local" city came from. `device` is the browser's own position, sent
 * only after the visitor asks for it; `network` is the hosting edge's guess from the IP
 * address; `default` means neither matched a city with open auctions.
 */
export type LocalCitySource = 'device' | 'network' | 'default';

/** The homepage's city-aware hero line and "Latest Listings" rail. */
export interface LocalListings {
  city: CityFacet;
  source: LocalCitySource;
  listings: ListingCard[];
}
