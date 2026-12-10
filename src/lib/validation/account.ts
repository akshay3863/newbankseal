import { z } from 'zod';

/**
 * Input contracts for the signed-in user's own data (`/api/me/**`, 05).
 *
 * No schema here accepts a user id. The owner of every row is the session's user, set by
 * the service — a body field naming an owner would be an IDOR waiting to happen. Objects
 * are `.strict()` so an unexpected field is an error rather than silently ignored.
 */

export const uuidParamSchema = z.object({ id: z.string().uuid() });
export const listingIdParamSchema = z.object({ listingId: z.string().uuid() });

/** Saving addresses the listing by the id every public card already carries. */
export const saveListingSchema = z.object({ listingId: z.string().uuid('Invalid listing') }).strict();

const catalogSlug = z
  .string()
  .trim()
  .min(1)
  .max(80)
  .regex(/^[a-z0-9-]+$/, 'Invalid value');

const rupees = z.number().int('Use whole rupees').min(0).max(100_000_000_000);

/**
 * The filters a saved search stores — `SavedSearchFilters` in `@/domain/account`: the
 * browse filters minus paging, sort and auction status, plus a start-date window.
 */
export const savedSearchFiltersSchema = z
  .object({
    q: z.string().trim().min(2).max(120).optional(),
    city: catalogSlug.optional(),
    state: catalogSlug.optional(),
    bank: catalogSlug.optional(),
    category: catalogSlug.optional(),
    possession: z.enum(['physical', 'symbolic', 'constructive']).optional(),
    minReserveInr: rupees.optional(),
    maxReserveInr: rupees.optional(),
    auctionWithinDays: z.number().int().min(1).max(365).optional(),
  })
  .strict()
  .refine(
    (f) => f.minReserveInr === undefined || f.maxReserveInr === undefined || f.minReserveInr <= f.maxReserveInr,
    { message: 'Minimum reserve must not exceed the maximum', path: ['maxReserveInr'] },
  )
  .refine((f) => Object.values(f).some((value) => value !== undefined), {
    // A search with no criteria would match every new listing: a newsletter, not an
    // alert, and the combination most likely to be sent by mistake.
    message: 'Choose at least one filter',
  });

const savedSearchName = z.string().trim().min(2, 'Give the search a name').max(80, 'Keep the name under 80 characters');
const frequency = z.enum(['DAILY', 'WEEKLY']);

export const createSavedSearchSchema = z
  .object({
    name: savedSearchName,
    filters: savedSearchFiltersSchema,
    frequency: frequency.default('DAILY'),
    // Off unless the user turns it on: digests are marketing-style mail (05).
    alertsEnabled: z.boolean().default(false),
  })
  .strict();

export const updateSavedSearchSchema = z
  .object({
    name: savedSearchName.optional(),
    filters: savedSearchFiltersSchema.optional(),
    frequency: frequency.optional(),
    alertsEnabled: z.boolean().optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, { message: 'Nothing to update' });

export const updateNotificationPreferenceSchema = z
  .object({
    auctionReminders: z.boolean().optional(),
    savedSearchDigests: z.boolean().optional(),
    announcements: z.boolean().optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, { message: 'Nothing to update' });

export const savedListingsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).max(500).default(1),
  perPage: z.coerce.number().int().min(1).max(50).default(12),
});

const base64url = (max: number) => z.string().min(1).max(max).regex(/^[A-Za-z0-9_-]+=*$/);

/**
 * A browser's push subscription, as `PushSubscription.toJSON()` gives it. The endpoint is
 * also checked against the known push services on the server (`isAllowedPushEndpoint`).
 */
export const pushSubscriptionSchema = z
  .object({
    endpoint: z.string().url().max(1000),
    keys: z.object({ p256dh: base64url(200), auth: base64url(100) }).strict(),
  })
  .strict();

export const pushEndpointSchema = z.object({ endpoint: z.string().url().max(1000) }).strict();

/** The signature inside is checked by the server; this only bounds what it has to read. */
export const unsubscribeQuerySchema = z.object({ token: z.string().max(200).optional() });

export type CreateSavedSearchInput = z.infer<typeof createSavedSearchSchema>;
export type UpdateSavedSearchInput = z.infer<typeof updateSavedSearchSchema>;
export type UpdateNotificationPreferenceInput = z.infer<typeof updateNotificationPreferenceSchema>;
export type PushSubscriptionInput = z.infer<typeof pushSubscriptionSchema>;
