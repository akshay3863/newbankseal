import { pgEnum } from 'drizzle-orm/pg-core';

/**
 * Roles are ordered least- to most-privileged. Authorization is never done by
 * comparing strings at a call site — always go through `src/server/auth/rbac.ts`.
 */
export const userRoleEnum = pgEnum('user_role', ['buyer', 'seller', 'bank_officer', 'admin']);

export const userStatusEnum = pgEnum('user_status', ['pending_verification', 'active', 'suspended', 'deactivated']);

export const assetTypeEnum = pgEnum('asset_type', [
  'residential',
  'commercial',
  'industrial',
  'vehicle',
  'machinery',
  'gold',
  'land',
]);

/**
 * Editorial lifecycle (ADR D7, `src/domain/listing-status.ts`). Stored lower-case like
 * every other enum; the repository maps it to the contract's upper-case names.
 *
 * Migration 0004 collapsed the earlier seven values into these four. `auction_live` and
 * `expired` described the *auction*, which is now derived from `auctions` rows at read
 * time, so they became `published`; `pending_review` became `draft`, `sold` became
 * `closed` and `withdrawn` became `cancelled`.
 */
export const listingStatusEnum = pgEnum('listing_status', ['draft', 'published', 'closed', 'cancelled']);

export const saleTypeEnum = pgEnum('sale_type', ['sarfaesi', 'liquidation', 'drt', 'private_treaty']);

export const enquiryStatusEnum = pgEnum('enquiry_status', ['new', 'contacted', 'qualified', 'closed']);

/**
 * How the lender holds the asset. Physical possession means the bank has the keys;
 * symbolic means it holds title but the occupant is still in place, which materially
 * changes what a buyer is taking on — so it is a first-class filter, not a note.
 */
export const possessionTypeEnum = pgEnum('possession_type', ['physical', 'symbolic', 'constructive']);

/** Units auctions are actually quoted in across India. */
export const areaUnitEnum = pgEnum('area_unit', ['sqft', 'sqyd', 'sqm', 'acre', 'hectare']);

/** Categories the "Nearby Places" tabs filter by. */
export const nearbyCategoryEnum = pgEnum('nearby_category', [
  'connectivity',
  'hospital',
  'school',
  'restaurant',
  'banking',
]);

/** How often a saved search may send a digest (05, 06). */
export const alertFrequencyEnum = pgEnum('alert_frequency', ['daily', 'weekly']);

/**
 * Lifecycle of one outbound email (06). `suppressed` is terminal: the address bounced or
 * complained, and the row records that a send was skipped rather than silently dropped.
 */
export const notificationDeliveryStatusEnum = pgEnum('notification_delivery_status', [
  'pending',
  'sent',
  'failed',
  'suppressed',
]);

export const emailSuppressionReasonEnum = pgEnum('email_suppression_reason', ['bounce', 'complaint', 'manual']);

/**
 * What an admin broadcast is, which decides who may receive it by email.
 *
 * `announcement` is news or offers: the privacy policy promises marketing mail only with
 * consent, so it goes to people who turned on `notification_preferences.announcements`.
 * `service` is a notice every account holder needs (an outage, a change to the terms) and
 * goes to everyone who can be reached, like a password-reset email.
 */
export const broadcastKindEnum = pgEnum('broadcast_kind', ['announcement', 'service']);

/** `sending` until every recipient has been dealt with; then `sent`. */
export const broadcastStatusEnum = pgEnum('broadcast_status', ['sending', 'sent']);
