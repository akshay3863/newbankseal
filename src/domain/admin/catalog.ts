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
  displayOrder: number;
  listingCount: number;
}

export interface AdminCity {
  id: string;
  /** Permanent once created: saved searches and `/cities/[slug]` refer to it. */
  slug: string;
  name: string;
  state: string;
  isPopular: boolean;
  listingCount: number;
}

/** Choices for the listing form, as a select takes them. */
export type ListingFormOptions = Record<'banks' | 'cities' | 'categories', Array<{ value: string; label: string }>>;
