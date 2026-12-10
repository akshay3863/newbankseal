import { relations } from 'drizzle-orm';
import { index, integer, pgTable, smallint, uniqueIndex, uuid, varchar } from 'drizzle-orm/pg-core';
import { assetTypeEnum } from './enums';

/** Lending institutions whose assets are listed. Slug is the public URL key. */
export const banks = pgTable(
  'banks',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    slug: varchar('slug', { length: 80 }).notNull(),
    name: varchar('name', { length: 160 }).notNull(),
    shortName: varchar('short_name', { length: 40 }),
    logoUrl: varchar('logo_url', { length: 500 }),
    /**
     * Auction-desk contact. Gated on the detail page: publishing it openly would turn
     * the site into a scraped lead list for every bank's recovery department.
     */
    contactName: varchar('contact_name', { length: 120 }),
    contactPhone: varchar('contact_phone', { length: 20 }),
    contactEmail: varchar('contact_email', { length: 320 }),
    /**
     * Public profile, shown on `/banks/[slug]`: who the bank is and where its head office
     * is. Unlike the desk contact above, all of this is on the bank's own website already.
     */
    about: varchar('about', { length: 600 }),
    website: varchar('website', { length: 200 }),
    addressLine: varchar('address_line', { length: 240 }),
    city: varchar('city', { length: 120 }),
    state: varchar('state', { length: 80 }),
    pincode: varchar('pincode', { length: 6 }),
    /** @deprecated Counts are live (`catalog-repository.ts`). Drop with the next migration. */
    listingCount: integer('listing_count').notNull().default(0),
    displayOrder: smallint('display_order').notNull().default(0),
  },
  (table) => [uniqueIndex('banks_slug_key').on(table.slug), index('banks_display_order_idx').on(table.displayOrder)],
);

export type Bank = typeof banks.$inferSelect;

/** Indian cities with auction activity. */
export const cities = pgTable(
  'cities',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    slug: varchar('slug', { length: 80 }).notNull(),
    name: varchar('name', { length: 120 }).notNull(),
    state: varchar('state', { length: 80 }).notNull(),
    /** @deprecated See `banks.listingCount`. */
    listingCount: integer('listing_count').notNull().default(0),
    isPopular: smallint('is_popular').notNull().default(0),
  },
  (table) => [
    uniqueIndex('cities_slug_key').on(table.slug),
    index('cities_state_idx').on(table.state),
    index('cities_listing_count_idx').on(table.listingCount.desc()),
  ],
);

export type City = typeof cities.$inferSelect;

/**
 * A bank's branches, each in one city. The tree a visitor filters by — bank, state, city,
 * branch — is grouped from these rows rather than stored: the state comes from the city,
 * so a branch can never sit under a state its city is not in.
 *
 * The slug is unique within its bank, not across banks ("ring-road" will exist for many),
 * and like the bank's own slug it is permanent: saved searches store it as a filter.
 */
export const bankBranches = pgTable(
  'bank_branches',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    bankId: uuid('bank_id')
      .notNull()
      .references(() => banks.id, { onDelete: 'cascade' }),
    cityId: uuid('city_id')
      .notNull()
      .references(() => cities.id, { onDelete: 'restrict' }),
    slug: varchar('slug', { length: 80 }).notNull(),
    name: varchar('name', { length: 120 }).notNull(),
    /** Optional; validated as an IFSC when given. */
    ifsc: varchar('ifsc', { length: 11 }),
    addressLine: varchar('address_line', { length: 240 }),
    pincode: varchar('pincode', { length: 6 }),
    /**
     * Phone and email stay admin-only, off the public bank page: an admin may well enter
     * the auction desk's own line here, and that contact is gated (see `banks.contactName`).
     */
    phone: varchar('phone', { length: 20 }),
    email: varchar('email', { length: 320 }),
  },
  (table) => [
    uniqueIndex('bank_branches_bank_slug_key').on(table.bankId, table.slug),
    // The target of `listings`' composite key, which stops a listing naming another bank's branch.
    uniqueIndex('bank_branches_id_bank_key').on(table.id, table.bankId),
    index('bank_branches_city_idx').on(table.cityId),
  ],
);

export type BankBranch = typeof bankBranches.$inferSelect;

/** Top-level asset categories shown on the home grid. */
export const categories = pgTable(
  'categories',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    slug: varchar('slug', { length: 80 }).notNull(),
    name: varchar('name', { length: 120 }).notNull(),
    assetType: assetTypeEnum('asset_type').notNull(),
    /** Lucide icon name resolved through an allow-list map on the client. */
    iconKey: varchar('icon_key', { length: 40 }).notNull(),
    /** @deprecated See `banks.listingCount`. */
    listingCount: integer('listing_count').notNull().default(0),
    displayOrder: smallint('display_order').notNull().default(0),
  },
  (table) => [uniqueIndex('categories_slug_key').on(table.slug)],
);

export type Category = typeof categories.$inferSelect;

export const banksRelations = relations(banks, ({ many }) => ({ branches: many(bankBranches) }));

export const bankBranchesRelations = relations(bankBranches, ({ one }) => ({
  bank: one(banks, { fields: [bankBranches.bankId], references: [banks.id] }),
  city: one(cities, { fields: [bankBranches.cityId], references: [cities.id] }),
}));
