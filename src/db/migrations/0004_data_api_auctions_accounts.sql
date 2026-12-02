-- 0004 — Data/API workstream (02, ADR D7/D8).
--
-- Hand-edited after `drizzle-kit generate`; the snapshot is untouched. Three additions
-- the generator cannot know about, each marked HAND-EDITED below:
--   1. Backfill: one `auctions` row per existing listing from its inline columns.
--      Events of withdrawn listings are stamped cancelled; nothing else is inferred.
--   2. Status mapping from the seven old values to the four contract states.
--   3. The column default is dropped and restored around the enum swap — the generated
--      `DROP TYPE` otherwise fails, because the default still depends on the old type.
--
-- The inline auction columns on `listings` are kept (now nullable) so this migration is
-- reversible by hand; a later migration drops them once production data is verified.
-- Runs inside the migrator's single transaction: a failure leaves nothing half-applied.
CREATE TYPE "public"."alert_frequency" AS ENUM('daily', 'weekly');--> statement-breakpoint
CREATE TYPE "public"."email_suppression_reason" AS ENUM('bounce', 'complaint', 'manual');--> statement-breakpoint
CREATE TYPE "public"."notification_delivery_status" AS ENUM('pending', 'sent', 'failed', 'suppressed');--> statement-breakpoint
CREATE TABLE "listing_slug_redirects" (
	"old_slug" varchar(200) PRIMARY KEY NOT NULL,
	"listing_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "auctions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"listing_id" uuid NOT NULL,
	"bank_id" uuid NOT NULL,
	"reserve_price_paise" bigint NOT NULL,
	"emd_amount_paise" bigint NOT NULL,
	"bid_increment_paise" bigint,
	"starts_at" timestamp with time zone,
	"ends_at" timestamp with time zone,
	"emd_deadline_at" timestamp with time zone,
	"cancelled_at" timestamp with time zone,
	"is_reauction" boolean DEFAULT false NOT NULL,
	"notice_url" varchar(500),
	"source_reference" varchar(120),
	"last_verified_at" timestamp with time zone,
	"public_contact" varchar(300),
	"created_by_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "auctions_reserve_price_positive" CHECK ("auctions"."reserve_price_paise" > 0),
	CONSTRAINT "auctions_emd_non_negative" CHECK ("auctions"."emd_amount_paise" >= 0),
	CONSTRAINT "auctions_bid_increment_positive" CHECK ("auctions"."bid_increment_paise" is null or "auctions"."bid_increment_paise" > 0),
	CONSTRAINT "auctions_window_ordered" CHECK ("auctions"."ends_at" is null or "auctions"."starts_at" is null or "auctions"."ends_at" > "auctions"."starts_at"),
	CONSTRAINT "auctions_notice_url_https" CHECK ("auctions"."notice_url" is null or "auctions"."notice_url" like 'https://%')
);
--> statement-breakpoint
CREATE TABLE "notification_preferences" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"auction_reminders" boolean DEFAULT false NOT NULL,
	"saved_search_digests" boolean DEFAULT false NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "saved_searches" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"name" varchar(80) NOT NULL,
	"filters" jsonb NOT NULL,
	"frequency" "alert_frequency" DEFAULT 'daily' NOT NULL,
	"alerts_enabled" boolean DEFAULT false NOT NULL,
	"last_notified_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "email_suppressions" (
	"email_normalized" varchar(320) PRIMARY KEY NOT NULL,
	"reason" "email_suppression_reason" NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "notification_deliveries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"event_type" varchar(48) NOT NULL,
	"idempotency_key" varchar(200) NOT NULL,
	"status" "notification_delivery_status" DEFAULT 'pending' NOT NULL,
	"provider_message_id" varchar(200),
	"attempts" smallint DEFAULT 0 NOT NULL,
	"last_error" varchar(500),
	"next_attempt_at" timestamp with time zone,
	"sent_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "listings" DROP CONSTRAINT "listings_reserve_price_positive";--> statement-breakpoint
ALTER TABLE "listings" DROP CONSTRAINT "listings_emd_non_negative";--> statement-breakpoint
DROP INDEX "listings_auction_starts_idx";--> statement-breakpoint
ALTER TABLE "listings" ALTER COLUMN "reserve_price_paise" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "listings" ALTER COLUMN "emd_amount_paise" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "listing_images" ADD COLUMN "cloudinary_public_id" varchar(255);--> statement-breakpoint
ALTER TABLE "listing_images" ADD COLUMN "width" integer;--> statement-breakpoint
ALTER TABLE "listing_images" ADD COLUMN "height" integer;--> statement-breakpoint
ALTER TABLE "listing_images" ADD COLUMN "created_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "listing_slug_redirects" ADD CONSTRAINT "listing_slug_redirects_listing_id_listings_id_fk" FOREIGN KEY ("listing_id") REFERENCES "public"."listings"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "auctions" ADD CONSTRAINT "auctions_listing_id_listings_id_fk" FOREIGN KEY ("listing_id") REFERENCES "public"."listings"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "auctions" ADD CONSTRAINT "auctions_bank_id_banks_id_fk" FOREIGN KEY ("bank_id") REFERENCES "public"."banks"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "auctions" ADD CONSTRAINT "auctions_created_by_id_users_id_fk" FOREIGN KEY ("created_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
-- HAND-EDITED (1): backfill auction events from the pre-0004 inline columns.
INSERT INTO "auctions" (
	"listing_id", "bank_id", "reserve_price_paise", "emd_amount_paise", "bid_increment_paise",
	"starts_at", "ends_at", "emd_deadline_at", "cancelled_at", "is_reauction", "created_at", "updated_at"
)
SELECT
	"id", "bank_id", "reserve_price_paise", "emd_amount_paise", "bid_increment_paise",
	"auction_starts_at", "auction_ends_at", "emd_due_at",
	CASE WHEN "status"::text = 'withdrawn' THEN "updated_at" END,
	"is_reauction", "created_at", "updated_at"
FROM "listings"
WHERE "reserve_price_paise" IS NOT NULL;--> statement-breakpoint
ALTER TABLE "notification_preferences" ADD CONSTRAINT "notification_preferences_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "saved_searches" ADD CONSTRAINT "saved_searches_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notification_deliveries" ADD CONSTRAINT "notification_deliveries_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "auctions_listing_starts_idx" ON "auctions" USING btree ("listing_id","starts_at");--> statement-breakpoint
CREATE INDEX "auctions_starts_at_idx" ON "auctions" USING btree ("starts_at");--> statement-breakpoint
CREATE INDEX "auctions_bank_idx" ON "auctions" USING btree ("bank_id");--> statement-breakpoint
CREATE INDEX "saved_searches_user_idx" ON "saved_searches" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE INDEX "saved_searches_alerts_idx" ON "saved_searches" USING btree ("alerts_enabled","frequency");--> statement-breakpoint
CREATE UNIQUE INDEX "notification_deliveries_idempotency_key" ON "notification_deliveries" USING btree ("idempotency_key");--> statement-breakpoint
CREATE INDEX "notification_deliveries_retry_idx" ON "notification_deliveries" USING btree ("status","next_attempt_at");--> statement-breakpoint
CREATE INDEX "notification_deliveries_user_created_idx" ON "notification_deliveries" USING btree ("user_id","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE UNIQUE INDEX "listing_images_cloudinary_public_id_key" ON "listing_images" USING btree ("cloudinary_public_id");--> statement-breakpoint
CREATE INDEX "listings_status_asset_type_idx" ON "listings" USING btree ("status","asset_type");--> statement-breakpoint
ALTER TABLE "listings" ADD CONSTRAINT "listings_reserve_price_positive" CHECK ("listings"."reserve_price_paise" is null or "listings"."reserve_price_paise" > 0);--> statement-breakpoint
ALTER TABLE "listings" ADD CONSTRAINT "listings_emd_non_negative" CHECK ("listings"."emd_amount_paise" is null or "listings"."emd_amount_paise" >= 0);--> statement-breakpoint
-- HAND-EDITED (3): the default references the old type; drop it before the swap.
ALTER TABLE "public"."listings" ALTER COLUMN "status" DROP DEFAULT;--> statement-breakpoint
ALTER TABLE "public"."listings" ALTER COLUMN "status" SET DATA TYPE text;--> statement-breakpoint
-- HAND-EDITED (2): seven stored values → four contract states (ADR D7).
-- `auction_live` and `expired` described the auction, which is now derived from `auctions`.
UPDATE "public"."listings" SET "status" = CASE "status"
	WHEN 'pending_review' THEN 'draft'
	WHEN 'auction_live' THEN 'published'
	WHEN 'expired' THEN 'published'
	WHEN 'sold' THEN 'closed'
	WHEN 'withdrawn' THEN 'cancelled'
	ELSE "status"
END;--> statement-breakpoint
DROP TYPE "public"."listing_status";--> statement-breakpoint
CREATE TYPE "public"."listing_status" AS ENUM('draft', 'published', 'closed', 'cancelled');--> statement-breakpoint
ALTER TABLE "public"."listings" ALTER COLUMN "status" SET DATA TYPE "public"."listing_status" USING "status"::"public"."listing_status";--> statement-breakpoint
-- HAND-EDITED (3): restore the default on the new type.
ALTER TABLE "public"."listings" ALTER COLUMN "status" SET DEFAULT 'draft';