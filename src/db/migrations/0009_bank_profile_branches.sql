CREATE TABLE "bank_branches" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"bank_id" uuid NOT NULL,
	"city_id" uuid NOT NULL,
	"slug" varchar(80) NOT NULL,
	"name" varchar(120) NOT NULL,
	"ifsc" varchar(11),
	"address_line" varchar(240),
	"pincode" varchar(6),
	"phone" varchar(20)
);
--> statement-breakpoint
ALTER TABLE "banks" ADD COLUMN "about" varchar(600);--> statement-breakpoint
ALTER TABLE "banks" ADD COLUMN "website" varchar(200);--> statement-breakpoint
ALTER TABLE "banks" ADD COLUMN "address_line" varchar(240);--> statement-breakpoint
ALTER TABLE "banks" ADD COLUMN "city" varchar(120);--> statement-breakpoint
ALTER TABLE "banks" ADD COLUMN "state" varchar(80);--> statement-breakpoint
ALTER TABLE "banks" ADD COLUMN "pincode" varchar(6);--> statement-breakpoint
ALTER TABLE "listings" ADD COLUMN "branch_id" uuid;--> statement-breakpoint
ALTER TABLE "bank_branches" ADD CONSTRAINT "bank_branches_bank_id_banks_id_fk" FOREIGN KEY ("bank_id") REFERENCES "public"."banks"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bank_branches" ADD CONSTRAINT "bank_branches_city_id_cities_id_fk" FOREIGN KEY ("city_id") REFERENCES "public"."cities"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "bank_branches_bank_slug_key" ON "bank_branches" USING btree ("bank_id","slug");--> statement-breakpoint
CREATE UNIQUE INDEX "bank_branches_id_bank_key" ON "bank_branches" USING btree ("id","bank_id");--> statement-breakpoint
CREATE INDEX "bank_branches_city_idx" ON "bank_branches" USING btree ("city_id");--> statement-breakpoint
ALTER TABLE "listings" ADD CONSTRAINT "listings_branch_bank_fk" FOREIGN KEY ("branch_id","bank_id") REFERENCES "public"."bank_branches"("id","bank_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "listings_branch_idx" ON "listings" USING btree ("branch_id");