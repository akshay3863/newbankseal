/**
 * Admin views of the reference data (04: `/admin/banks`, `/admin/locations`).
 *
 * Unlike `BankFacet`, a bank here carries the auction desk's contact. That contact is
 * gated on public pages (`listing:view_protected`), so this shape stays admin-only
 * (ADR D12).
 *
 * `listingCount` is counted live from published listings, not read from the
 * denormalised counter, so an admin is never shown a stale figure.
 */

import type { AssetType } from '@/domain/listing';

export interface AdminBank {
  id: string;
  /** Permanent once created: saved searches and `/banks/[slug]` refer to it. */
  slug: string;
  name: string;
  shortName: string | null;
  logoUrl: string | null;
  contactName: string | null;
  contactPhone: string | null;
  contactEmail: string | null;
  about: string | null;
  website: string | null;
  addressLine: string | null;
  city: string | null;
  state: string | null;
  pincode: string | null;
  displayOrder: number;
  /** Published listings. */
  listingCount: number;
  /** Listings in any state, published or not: a bank with any cannot be deleted. */
  totalListings: number;
  branchCount: number;
}

/** One branch, with the city and state it sits in. */
export interface AdminBranch {
  id: string;
  bankId: string;
  /** Permanent once created, like the bank's: saved searches store it. */
  slug: string;
  name: string;
  ifsc: string | null;
  cityId: string;
  cityName: string;
  state: string;
  addressLine: string | null;
  pincode: string | null;
  phone: string | null;
  email: string | null;
  /** Listings in any state; a branch with any cannot be deleted. */
  listingCount: number;
}

export interface AdminCity {
  id: string;
  /** Permanent once created: saved searches and `/cities/[slug]` refer to it. */
  slug: string;
  name: string;
  state: string;
  isPopular: boolean;
  /** Published listings. */
  listingCount: number;
  /** Listings in any state. With any, or with a bank branch here, the city cannot be deleted. */
  totalListings: number;
  branchCount: number;
}

/**
 * Choices for the listing form, as a select takes them. Cities carry their state, so the
 * form can offer the state first and then only its cities; categories carry their asset
 * type, so the form can offer only those that fit.
 */
export interface ListingFormOptions {
  banks: Array<{ value: string; label: string }>;
  /** Every bank's branches; the form offers those of the chosen bank. */
  branches: Array<{ value: string; label: string; bankId: string; cityId: string }>;
  cities: Array<{ value: string; label: string; state: string }>;
  categories: Array<{ value: string; label: string; assetType: AssetType }>;
}
