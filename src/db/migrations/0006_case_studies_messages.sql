ALTER TABLE "enquiries" ALTER COLUMN "listing_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "enquiries" ALTER COLUMN "phone" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "articles" ADD COLUMN "kind" varchar(20) DEFAULT 'article' NOT NULL;