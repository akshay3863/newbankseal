import { z } from 'zod';
import { MAX_PAGE, MAX_PER_PAGE } from '@/domain/api';
import type { AssetType } from '@/domain/listing';
import { checkListingAttributes, INDIA_BOUNDS, MAX_ATTRIBUTE_KEYS } from '@/domain/listing-attributes';

/**
 * Input contracts for the admin listing and auction forms (04), enforced by the write
 * service in `src/server/services/admin/`. The browser reuses them for instant feedback.
 *
 * Money is whole rupees (ADR D5). Times arrive as IST wall-clock values from
 * `<input type="datetime-local">` and leave these schemas as UTC `Date`s (D6), so nothing
 * downstream depends on the zone of the host that parsed them.
 */

// --- IST wall clock ------------------------------------------------------------------

/** Asia/Kolkata is UTC+05:30 all year: India observes no daylight saving. */
const IST_OFFSET_MS = 330 * 60_000;
const IST_INPUT = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/;

/**
 * `2026-12-15T11:00` read as India time → the UTC instant. Null for anything that is not
 * a real calendar minute (`2026-02-30T10:00` included), so no `Date` rollover can turn a
 * typo into a different, valid-looking auction date.
 */
export function istInputToUtc(value: string): Date | null {
  const match = IST_INPUT.exec(value);
  if (!match) return null;
  const [year, month, day, hour, minute] = match.slice(1).map(Number) as [number, number, number, number, number];
  if (year < 2000 || year > 2100 || hour > 23 || minute > 59) return null;

  const wallClock = Date.UTC(year, month - 1, day, hour, minute);
  const check = new Date(wallClock);
  if (check.getUTCMonth() !== month - 1 || check.getUTCDate() !== day) return null;
  return new Date(wallClock - IST_OFFSET_MS);
}

/** The inverse, for filling a `datetime-local` input from a stored ISO-8601 instant. */
export function toIstInputValue(value: string | Date | null): string {
  if (value === null) return '';
  const time = (value instanceof Date ? value : new Date(value)).getTime();
  if (Number.isNaN(time)) return '';
  return new Date(time + IST_OFFSET_MS).toISOString().slice(0, 16);
}

const istDateTime = z
  .string()
  .trim()
  .transform((value, ctx) => {
    const date = istInputToUtc(value);
    if (!date) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Enter a valid date and time' });
      return z.NEVER;
    }
    return date;
  });

// --- Shared field shapes ---------------------------------------------------------------

/** Optional free text: blank means "none", stored as null rather than an empty string. */
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Keep this under ${max} characters`)
    .transform((value) => (value === '' ? null : value))
    .nullable();

const uuid = (message: string) => z.string().uuid(message);

/** ₹10,000 crore — far inside `Number.MAX_SAFE_INTEGER` once converted to paise. */
const MAX_RUPEES = 100_000_000_000;
const rupees = z.number({ error: 'Enter an amount in rupees' }).int('Use whole rupees').max(MAX_RUPEES, 'That amount is too large');

/**
 * The bank's notice, rendered as a link on a public page (ADR D9). https only, and no
 * embedded credentials, so the link can be neither `javascript:` nor a phishing lure
 * dressed up as the bank.
 */
export const noticeUrlSchema = z
  .string()
  .trim()
  .max(500, 'Keep the link under 500 characters')
  .url('Enter the full link to the notice')
  .refine((value) => {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password;
  }, 'Use the https:// link to the notice');

/**
 * A slug chosen by an admin. Stricter than the public `listingSlugSchema`, which only has
 * to be safe to look up: this one becomes a permanent URL, so no doubled or edge hyphens.
 */
export const adminSlugSchema = z
  .string()
  .trim()
  .min(3, 'Use at least 3 characters')
  .max(200)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Use lower-case letters, digits and single hyphens');

const assetType = z.enum(['residential', 'commercial', 'industrial', 'vehicle', 'machinery', 'gold', 'land']);
const saleType = z.enum(['sarfaesi', 'liquidation', 'drt', 'private_treaty']);
const possessionType = z.enum(['physical', 'symbolic', 'constructive']);
const areaUnit = z.enum(['sqft', 'sqyd', 'sqm', 'acre', 'hectare']);

/** `numeric(12, 3)`: at most three decimals, below a billion. */
const areaValue = z
  .number()
  .positive('Area must be more than zero')
  .max(999_999_999, 'That area is too large')
  .refine((value) => Math.abs(Math.round(value * 1000) - value * 1000) < 1e-6, 'Use at most three decimals');

const pincode = z
  .string()
  .trim()
  .transform((value) => (value === '' ? null : value))
  .pipe(z.string().regex(/^[1-9][0-9]{5}$/, 'Enter a 6-digit PIN code').nullable())
  .nullable();

/**
 * A map coordinate inside India. Rounded to `COORDINATE_DECIMALS` by the service, not
 * here: the client's value is checked as sent, and stored only once made imprecise.
 */
const coordinate = (min: number, max: number, name: string) =>
  z
    .number({ error: `Enter the ${name} as a number` })
    .refine(Number.isFinite, `Enter the ${name} as a number`)
    .refine((value) => value >= min && value <= max, 'That point is outside India. Pick it on the map.');

/**
 * The raw shape of asset-type details. Only bounded here; which keys and values are
 * allowed depends on the asset type, which `checkListingAttributes` applies.
 */
const attributesShape = z
  .record(z.string().max(40), z.union([z.string().max(300), z.number(), z.boolean(), z.null()]))
  .refine((value) => Object.keys(value).length <= MAX_ATTRIBUTE_KEYS, 'Too many details');

// --- Listing --------------------------------------------------------------------------

const listingFields = {
  title: z.string().trim().min(10, 'Use at least 10 characters').max(200, 'Keep the title under 200 characters'),
  description: optionalText(20_000),
  assetType,
  saleType,
  possessionType,
  categoryId: uuid('Choose a category').nullable(),
  bankId: uuid('Choose a bank'),
  /** The selling branch, when the notice names one. Must be one of `bankId`'s branches. */
  branchId: uuid('Choose a branch').nullable(),
  cityId: uuid('Choose a city'),
  addressLine: optionalText(300),
  locality: optionalText(120),
  pincode,
  areaValue: areaValue.nullable(),
  areaUnit: areaUnit.nullable(),
  buildingName: optionalText(160),
  /** Personal data: stored and shown to admins, never logged or audited by value. */
  borrowerName: optionalText(160),
  /** Locality-level pin for the public map. Both or neither. */
  latitude: coordinate(INDIA_BOUNDS.minLatitude, INDIA_BOUNDS.maxLatitude, 'latitude').nullable(),
  longitude: coordinate(INDIA_BOUNDS.minLongitude, INDIA_BOUNDS.maxLongitude, 'longitude').nullable(),
  attributes: attributesShape,
  isFeatured: z.boolean(),
};

type LocationAndDetails = {
  assetType?: AssetType;
  latitude?: number | null;
  longitude?: number | null;
  attributes?: Record<string, unknown>;
};

/**
 * Rules across fields that the object schema cannot express alone. In a partial update
 * a rule runs only when the body carries what it needs; the service re-checks the
 * merged result against the stored row.
 */
function refineLocationAndDetails(value: LocationAndDetails, ctx: z.RefinementCtx): void {
  if (value.latitude !== undefined && value.longitude !== undefined && (value.latitude === null) !== (value.longitude === null)) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Give both the latitude and the longitude, or pick the point on the map', path: ['latitude'] });
  }
  if (value.attributes && value.assetType) {
    const { issues } = checkListingAttributes(value.assetType, value.attributes);
    // One flat key per field (`attributes.bedrooms`), so `flatten()` keeps it apart.
    for (const [path, messages] of Object.entries(issues)) {
      for (const message of messages) ctx.addIssue({ code: z.ZodIssueCode.custom, message, path: [path] });
    }
  }
}

const areaPaired = (value: { areaValue?: number | null; areaUnit?: string | null }) =>
  value.areaValue === undefined || value.areaUnit === undefined || (value.areaValue === null) === (value.areaUnit === null);
const AREA_PAIRED = { message: 'Give the area together with its unit', path: ['areaUnit'] };

/**
 * A new draft. The slug and reference number are generated by the service, and status
 * always starts at DRAFT: publishing is a separate action that runs its own checks.
 */
export const createAdminListingSchema = z
  .object({
    ...listingFields,
    description: listingFields.description.optional(),
    saleType: saleType.default('sarfaesi'),
    possessionType: possessionType.default('physical'),
    categoryId: listingFields.categoryId.optional(),
    branchId: listingFields.branchId.optional(),
    addressLine: listingFields.addressLine.optional(),
    locality: listingFields.locality.optional(),
    pincode: listingFields.pincode.optional(),
    areaValue: listingFields.areaValue.optional(),
    areaUnit: listingFields.areaUnit.optional(),
    buildingName: listingFields.buildingName.optional(),
    borrowerName: listingFields.borrowerName.optional(),
    latitude: listingFields.latitude.optional(),
    longitude: listingFields.longitude.optional(),
    attributes: attributesShape.default({}),
    isFeatured: z.boolean().default(false),
  })
  .strict()
  .superRefine(refineLocationAndDetails)
  .refine((value) => (value.areaValue ?? null) === null || (value.areaUnit ?? null) !== null, AREA_PAIRED)
  .refine((value) => (value.areaUnit ?? null) === null || (value.areaValue ?? null) !== null, {
    ...AREA_PAIRED,
    path: ['areaValue'],
  });

/**
 * A partial edit. `slug` is honoured only as a deliberate change; after first publish it
 * leaves a redirect behind (ADR D4). `expectedUpdatedAt` is the edit form's copy of
 * `updatedAt`: when another admin saved in between, the write is refused with a 409
 * rather than silently overwriting their change.
 */
export const updateAdminListingSchema = z
  .object({
    ...listingFields,
    slug: adminSlugSchema,
    expectedUpdatedAt: z.string().datetime({ offset: true }),
  })
  .partial()
  .strict()
  .superRefine(refineLocationAndDetails)
  .refine(areaPaired, AREA_PAIRED)
  .refine(
    (value) => Object.keys(value).some((key) => key !== 'expectedUpdatedAt'),
    { message: 'Nothing to update' },
  );

/** The `/status` actions (ADR §4), each mapped to a target in the service. */
export const listingStatusActionSchema = z
  .object({ action: z.enum(['publish', 'unpublish', 'close', 'cancel', 'reinstate']) })
  .strict();

// --- Auction events -------------------------------------------------------------------

export interface AuctionTerms {
  reservePriceInr: number;
  emdAmountInr: number;
  startsAt: Date | null;
  endsAt: Date | null;
  emdDeadlineAt: Date | null;
}

/**
 * Rules across an event's fields. Exported because a partial update can only be checked
 * once merged with the stored event, which the service does with this same function.
 */
export function auctionTermIssues(terms: AuctionTerms): Record<string, string[]> {
  const issues: Record<string, string[]> = {};
  if (terms.emdAmountInr > terms.reservePriceInr) issues.emdAmountInr = ['EMD cannot exceed the reserve price'];
  if (terms.endsAt && !terms.startsAt) issues.startsAt = ['Give the start before the end'];
  if (terms.endsAt && terms.startsAt && terms.endsAt <= terms.startsAt) {
    issues.endsAt = ['The auction must end after it starts'];
  }
  if (terms.emdDeadlineAt && terms.startsAt && terms.emdDeadlineAt > terms.startsAt) {
    issues.emdDeadlineAt = ['The EMD deadline must be on or before the auction start'];
  }
  return issues;
}

const auctionFields = {
  /** The lender running this event; defaults to the listing's bank. */
  bankId: uuid('Choose a bank'),
  reservePriceInr: rupees.min(1, 'Enter the reserve price'),
  emdAmountInr: rupees.min(0, 'EMD cannot be negative'),
  bidIncrementInr: rupees.min(1, 'Bid increment must be more than zero').nullable(),
  /** Null: the bank has not announced a date yet. */
  startsAt: istDateTime.nullable(),
  endsAt: istDateTime.nullable(),
  emdDeadlineAt: istDateTime.nullable(),
  noticeUrl: noticeUrlSchema.nullable(),
  sourceReference: optionalText(120),
  /** When the admin last checked the event against the notice, in IST. */
  lastVerifiedAt: istDateTime.nullable(),
  publicContact: optionalText(300),
};

function refineTerms(value: Partial<AuctionTerms>, ctx: z.RefinementCtx): void {
  if (value.reservePriceInr === undefined || value.emdAmountInr === undefined) return;
  const issues = auctionTermIssues({
    reservePriceInr: value.reservePriceInr,
    emdAmountInr: value.emdAmountInr,
    startsAt: value.startsAt ?? null,
    endsAt: value.endsAt ?? null,
    emdDeadlineAt: value.emdDeadlineAt ?? null,
  });
  for (const [path, messages] of Object.entries(issues)) {
    for (const message of messages) ctx.addIssue({ code: z.ZodIssueCode.custom, message, path: [path] });
  }
}

export const createAuctionEventSchema = z
  .object({
    ...auctionFields,
    bankId: auctionFields.bankId.optional(),
    bidIncrementInr: auctionFields.bidIncrementInr.default(null),
    startsAt: auctionFields.startsAt.default(null),
    endsAt: auctionFields.endsAt.default(null),
    emdDeadlineAt: auctionFields.emdDeadlineAt.default(null),
    noticeUrl: auctionFields.noticeUrl.default(null),
    sourceReference: auctionFields.sourceReference.default(null),
    lastVerifiedAt: auctionFields.lastVerifiedAt.default(null),
    publicContact: auctionFields.publicContact.default(null),
  })
  .strict()
  .superRefine(refineTerms);

export const updateAuctionEventSchema = z
  .object(auctionFields)
  .partial()
  .strict()
  .superRefine(refineTerms)
  .refine((value) => Object.keys(value).length > 0, { message: 'Nothing to update' });

// --- Admin table ----------------------------------------------------------------------

/** Case-insensitive on the way in, so `?status=draft` works as well as `DRAFT`. */
const upper = z.string().trim().toUpperCase();

const catalogSlug = z
  .string()
  .trim()
  .max(80)
  .regex(/^[a-z0-9-]*$/, 'Invalid value')
  .optional();

export const adminListingQuerySchema = z.object({
  /** Title, reference number or slug. */
  q: z.string().trim().max(120).optional(),
  status: upper.pipe(z.enum(['DRAFT', 'PUBLISHED', 'CLOSED', 'CANCELLED'])).optional(),
  auctionStatus: upper.pipe(z.enum(['UPCOMING', 'LIVE', 'ENDED', 'CANCELLED'])).optional(),
  bank: catalogSlug,
  city: catalogSlug,
  sort: z.enum(['updated_desc', 'created_desc', 'starts_asc', 'title_asc']).default('updated_desc'),
  page: z.coerce.number().int().min(1).max(MAX_PAGE).default(1),
  perPage: z.coerce.number().int().min(1).max(MAX_PER_PAGE).default(25),
});

export const adminListingIdParamSchema = z.object({ id: z.string().uuid() });
export const adminAuctionParamSchema = z.object({ id: z.string().uuid(), auctionId: z.string().uuid() });

export type CreateAdminListingInput = z.infer<typeof createAdminListingSchema>;
export type UpdateAdminListingInput = z.infer<typeof updateAdminListingSchema>;
export type ListingStatusAction = z.infer<typeof listingStatusActionSchema>['action'];
export type CreateAuctionEventInput = z.infer<typeof createAuctionEventSchema>;
export type UpdateAuctionEventInput = z.infer<typeof updateAuctionEventSchema>;
export type AdminListingQuery = z.infer<typeof adminListingQuerySchema>;
