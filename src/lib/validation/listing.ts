import { z } from 'zod';
import { MAX_PAGE, MAX_PER_PAGE } from '@/domain/api';

/**
 * Input contracts for public listing surfaces.
 *
 * Like every schema in this folder, these are the server's validation; the browser
 * reuses them for instant feedback only.
 */

/**
 * A listing's public URL key. Bounded and character-restricted before it reaches a
 * query — it arrives as a visitor-controlled path segment or body field.
 */
export const listingSlugSchema = z
  .string()
  .trim()
  .max(200)
  .regex(/^[a-z0-9][a-z0-9-]*$/, 'Invalid listing');

const catalogSlug = (label: string) =>
  z
    .string()
    .trim()
    .max(80)
    .regex(/^[a-z0-9-]*$/, `Invalid ${label}`)
    .optional();

/**
 * Whole rupees from a query string. Bounded well inside `Number.MAX_SAFE_INTEGER` once
 * converted to paise (₹10,000 crore), and integer-only so no float reaches the bigint
 * comparison in SQL.
 */
const rupeeBound = z.coerce.number().int('Enter a whole number of rupees').min(0).max(100_000_000_000).optional();

/**
 * Query contract for public listing search — 01's `PropertyFilters`, as
 * `ListingFilters` (`@/domain/listing`). Used by `/explore` and `GET /api/listings`.
 *
 * Every field narrows within `publicScope()`; no value of this schema can widen what a
 * visitor sees. `auctionStatus` offers UPCOMING, LIVE and ENDED only — CANCELLED is not a
 * public filter — and when absent, browse shows lots a buyer can still act on (ADR D7).
 */
export const exploreQuerySchema = z
  .object({
    q: z.string().trim().max(120).optional(),
    city: catalogSlug('city'),
    /** State as a slug of its name, e.g. `maharashtra`, `tamil-nadu`. */
    state: catalogSlug('state'),
    category: catalogSlug('category'),
    bank: catalogSlug('bank'),
    /** A branch slug. Unique only within a bank, so it narrows nothing without `bank`. */
    branch: catalogSlug('branch'),
    possession: z.enum(['physical', 'symbolic', 'constructive']).optional(),
    minReserveInr: rupeeBound,
    maxReserveInr: rupeeBound,
    auctionStatus: z
      .string()
      .trim()
      .toUpperCase()
      .pipe(z.enum(['UPCOMING', 'LIVE', 'ENDED']))
      .optional(),
    /**
     * `all`: the visitor chose "anywhere in India". Without it, a page with no city or
     * state is given the visitor's own location (`resolveDefaultLocation`).
     */
    loc: z.literal('all').optional(),
    /** Marketing shortcuts surfaced as filter pills. */
    tag: z.enum(['popular', 'car-auction']).optional(),
    sort: z.enum(['newest', 'featured', 'price_asc', 'price_desc', 'soonest']).default('newest'),
    // Page is capped so a crafted `?page=999999` cannot force a huge OFFSET scan.
    page: z.coerce.number().int().min(1).max(MAX_PAGE).default(1),
    perPage: z.coerce.number().int().min(1).max(MAX_PER_PAGE).default(12),
  })
  .refine(
    (filters) =>
      filters.minReserveInr === undefined ||
      filters.maxReserveInr === undefined ||
      filters.minReserveInr <= filters.maxReserveInr,
    { message: 'Minimum reserve must not exceed the maximum', path: ['maxReserveInr'] },
  );

/** Bank and city pages: which page of results. */
export const inventoryPageQuerySchema = z.object({ page: z.coerce.number().int().min(1).max(MAX_PAGE).default(1) });

export type ExploreQuery = z.infer<typeof exploreQuerySchema>;

/** Contract for the listing assistant. */
export const listingQuestionSchema = z.object({
  slug: listingSlugSchema,
  // Bounded hard: this string is only ever matched against keywords, never executed
  // or interpolated, but an unbounded body is still a denial-of-service vector.
  question: z.string().trim().min(3, 'Ask a question').max(300, 'Keep questions under 300 characters'),
});

export type ListingQuestionInput = z.infer<typeof listingQuestionSchema>;

/**
 * Query for `GET /api/locations/nearby`. Coordinates are optional and travel together:
 * without them the server falls back to the network's guess. The browser rounds them to
 * two decimals (about a kilometre) before sending, and nothing narrower is needed to pick
 * a city, so anything finer is rounded again here rather than trusted.
 */
export const nearbyQuerySchema = z
  .object({
    lat: z.coerce.number().min(-90).max(90).optional(),
    lng: z.coerce.number().min(-180).max(180).optional(),
  })
  .refine((value) => (value.lat === undefined) === (value.lng === undefined), {
    message: 'Send both lat and lng, or neither.',
    path: ['lat'],
  })
  .transform((value) =>
    value.lat === undefined || value.lng === undefined
      ? { lat: undefined, lng: undefined }
      : { lat: Math.round(value.lat * 100) / 100, lng: Math.round(value.lng * 100) / 100 },
  );

export type NearbyQuery = z.infer<typeof nearbyQuerySchema>;
