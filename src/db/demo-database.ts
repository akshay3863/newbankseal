import 'server-only';

import { join } from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { eq, inArray } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { hashPassword } from '@/server/security/password';
import * as schema from './schema';
import {
  auctions,
  bankBranches,
  banks,
  categories,
  cities,
  enquiries,
  files,
  jobApplications,
  jobs,
  listingImages,
  listingNearbyPlaces,
  listings,
  notificationPreferences,
  savedSearches,
  users,
  watchlistItems,
} from './schema';
import { insertSeedData } from './seed-run';
import { PROPERTY_IMAGES, SAMPLE_PHOTOS_BY_ASSET_TYPE, demoNoticeUrl } from './seed-data';
import type { AssetType } from '@/domain/listing';
import { exampleAttributes } from '@/domain/listing-attributes';
import { LISTING_EXAMPLES } from '@/domain/listing-examples';

/**
 * The database behind `npm run dev:demo`: an in-memory Postgres with the real migrations
 * and dummy data, discarded when the server stops. It exists so every screen — including
 * admin screens that publish, delete and edit — can be used without touching Neon.
 *
 * Installed through the globals `client.ts` and `transaction.ts` already read, so no
 * application code knows it is there.
 */

const DEMO_PASSWORD = 'bank-seal-demo';
const DEMO_ADMIN = 'admin@demo.example';
const DEMO_USER = 'buyer@demo.example';

const DEMO_CV = Buffer.from('%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj 2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj 3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]>>endobj trailer<</Root 1 0 R>>\n%%EOF');

const DAY = 86_400_000;
const daysFromNow = (days: number) => new Date(Date.now() + days * DAY);

export async function startDemoDatabase(): Promise<void> {
  const db = drizzle(new PGlite(), { schema });
  await migrate(db, { migrationsFolder: join(process.cwd(), 'src/db/migrations') });
  await insertSeedData(db);
  await addDemoStates(db);
  await addDetailExamples(db);
  await addDemoBranches(db);
  await addAssetTypeExamples(db);

  Object.assign(globalThis, {
    __bankSealDb: db,
    __bankSealDemoTransaction: (work: (tx: unknown) => Promise<unknown>) => db.transaction((tx) => work(tx)),
  });
  console.log(`\n  Demo data ready. Sign in with password "${DEMO_PASSWORD}" as:\n    ${DEMO_ADMIN}  (super admin)\n    ${DEMO_USER}  (user)\n`);
  console.log(`  Detail page examples:\n    /listings/${DETAIL_EXAMPLE_SLUGS.full}  (every detail)\n    /listings/${DETAIL_EXAMPLE_SLUGS.minimal}  (minimal details)\n`);
  console.log(
    `  One example per asset type (the admin form's "Fill with example" uses the same values):\n${Object.entries(LISTING_EXAMPLES)
      .map(([type, example]) => `    /listings/${example.slug}  (${type})`)
      .join('\n')}\n`,
  );
}

/** The seed is all published, upcoming lots. The admin and account screens need the rest. */
async function addDemoStates(db: ReturnType<typeof drizzle<typeof schema>>): Promise<void> {
  const passwordHash = await hashPassword(DEMO_PASSWORD);
  const account = { passwordHash, status: 'active' as const, emailVerifiedAt: new Date() };
  await db.insert(users).values({ ...account, email: DEMO_ADMIN, emailNormalized: DEMO_ADMIN, fullName: 'Demo Admin', role: 'admin' });
  const [buyer] = await db
    .insert(users)
    .values({ ...account, email: DEMO_USER, emailNormalized: DEMO_USER, fullName: 'Demo Buyer', phone: '+919876543210', city: 'Pune', state: 'Maharashtra' })
    .returning({ id: users.id });

  const rows = await db.select({ id: listings.id, referenceNo: listings.referenceNo, bankId: listings.bankId }).from(listings).orderBy(listings.referenceNo);
  const at = (index: number) => {
    const row = rows[index];
    if (!row) throw new Error(`demo data: no listing at ${index}`);
    return row;
  };

  await db.update(listings).set({ status: 'draft', publishedAt: null }).where(eq(listings.id, at(0).id));
  await db.update(listings).set({ status: 'closed' }).where(eq(listings.id, at(1).id));
  await db.update(listings).set({ status: 'cancelled' }).where(eq(listings.id, at(2).id));
  // Live now, then ended, then ended and re-offered at a lower reserve.
  await db.update(auctions).set({ startsAt: daysFromNow(-0.05), endsAt: daysFromNow(0.5) }).where(eq(auctions.listingId, at(3).id));
  await db.update(auctions).set({ startsAt: daysFromNow(-6), endsAt: daysFromNow(-5.8) }).where(eq(auctions.listingId, at(4).id));
  await db
    .update(auctions)
    .set({ startsAt: daysFromNow(-40), endsAt: daysFromNow(-39.8), createdAt: daysFromNow(-60), reservePricePaise: 1_500_000_000n })
    .where(eq(auctions.listingId, at(5).id));
  await db.insert(auctions).values({
    listingId: at(5).id,
    bankId: at(5).bankId,
    reservePricePaise: 1_175_000_000n,
    emdAmountPaise: 117_500_000n,
    startsAt: daysFromNow(1),
    isReauction: true,
    noticeUrl: demoNoticeUrl(at(5).referenceNo),
  });

  // The seed gives each lot one photograph. These give the gallery every layout to show:
  // 1 (lot 007, untouched), 2, 3, 4, exactly 5, and 9 behind "+N more" (lot 004).
  const galleries: ReadonlyArray<readonly [index: number, count: number]> = [[3, 9], [7, 2], [8, 3], [9, 4], [10, 5]];
  for (const [index, count] of galleries) {
    const listingId = at(index).id;
    const [cover] = await db.select({ url: listingImages.url, alt: listingImages.alt }).from(listingImages).where(eq(listingImages.listingId, listingId));
    if (!cover) continue;
    await db.insert(listingImages).values(
      Array.from({ length: count - 1 }, (_, n) => ({
        listingId,
        url: PROPERTY_IMAGES[n % PROPERTY_IMAGES.length] ?? cover.url,
        alt: `${cover.alt}, photograph ${n + 2}`,
        position: n + 1,
      })),
    );
  }

  if (!buyer) return;
  await db.insert(watchlistItems).values([3, 5, 8, 9].map((index) => ({ userId: buyer.id, listingId: at(index).id })));
  // Interest in two lots, one already followed up, for the admin user popup.
  await db.insert(enquiries).values([
    { listingId: at(5).id, userId: buyer.id, fullName: 'Demo Buyer', email: DEMO_USER, phone: '+919876543210', message: 'Is a site visit possible before the auction?', createdAt: daysFromNow(-3) },
    { listingId: at(11).id, userId: buyer.id, fullName: 'Demo Buyer', email: DEMO_USER, phone: '+919876543210', status: 'contacted' as const, createdAt: daysFromNow(-9) },
  ]);
  await db.insert(notificationPreferences).values({ userId: buyer.id, auctionReminders: true, savedSearchDigests: true });
  await db.insert(savedSearches).values({
    userId: buyer.id,
    name: 'Flats in Pune under ₹40 lakh',
    filters: { city: 'pune', maxReserveInr: 4_000_000 },
    frequency: 'daily',
    alertsEnabled: true,
  });

  const [job] = await db.select({ id: jobs.id }).from(jobs).orderBy(jobs.slug).limit(1);
  if (!job) return;
  const [resume] = await db
    .insert(files)
    .values({ ownerId: buyer.id, name: 'demo-cv.pdf', contentType: 'application/pdf', isPrivate: true, size: DEMO_CV.length, data: DEMO_CV })
    .returning({ id: files.id });
  await db.insert(jobApplications).values({
    jobId: job.id,
    userId: buyer.id,
    fullName: 'Demo Buyer',
    email: DEMO_USER,
    phone: '+919800000000',
    message: 'I have read auction notices for two years and would like to do it for a living.',
    resumeId: resume?.id,
  });
}

/** Where the two detail-page examples live, so they can be opened directly. */
/**
 * A head office and a few branches for SBI, so `/banks/state-bank-of-india` shows its
 * State > City > Branch tree and the branch filter has listings to find. Up to two
 * branches in each of SBI's first four cities by listings; every SBI listing in such a
 * city is assigned to its first branch.
 *
 * Demo only, like the detail examples: branch names here are invented, and must not
 * reach a real database under a real bank's name. No IFSC, for the same reason.
 */
async function addDemoBranches(db: ReturnType<typeof drizzle<typeof schema>>): Promise<void> {
  const [sbi] = await db.select({ id: banks.id }).from(banks).where(eq(banks.slug, 'state-bank-of-india'));
  if (!sbi) return;
  await db
    .update(banks)
    .set({
      about: 'Demo profile. Edit it under Admin > Banks.',
      addressLine: 'Demo Head Office, Example Road',
      city: 'Mumbai',
      state: 'Maharashtra',
      pincode: '400021',
    })
    .where(eq(banks.id, sbi.id));

  const rows = await db
    .select({ id: listings.id, cityId: listings.cityId, cityName: cities.name, citySlug: cities.slug })
    .from(listings)
    .innerJoin(cities, eq(cities.id, listings.cityId))
    .where(eq(listings.bankId, sbi.id));
  const byCity = new Map<string, { name: string; slug: string; listingIds: string[] }>();
  for (const row of rows) {
    const city = byCity.get(row.cityId) ?? { name: row.cityName, slug: row.citySlug, listingIds: [] };
    city.listingIds.push(row.id);
    byCity.set(row.cityId, city);
  }

  const busiest = [...byCity.entries()].sort(([, a], [, b]) => b.listingIds.length - a.listingIds.length).slice(0, 4);
  for (const [cityId, city] of busiest) {
    const [main] = await db
      .insert(bankBranches)
      .values({ bankId: sbi.id, cityId, slug: `${city.slug}-main`, name: `${city.name} Main`, addressLine: 'Demo branch address', pincode: null })
      .returning({ id: bankBranches.id });
    await db
      .insert(bankBranches)
      .values({ bankId: sbi.id, cityId, slug: `${city.slug}-station-road`, name: 'Station Road', addressLine: 'Demo branch address' });
    if (main) await db.update(listings).set({ branchId: main.id }).where(inArray(listings.id, city.listingIds));
  }
}

export const DETAIL_EXAMPLE_SLUGS = {
  full: 'example-full-details-3-bhk-apartment-shankar-nagar-raipur',
  minimal: 'example-minimal-details-flat-raipur',
} as const;

/**
 * Two listings for checking the detail page at both extremes.
 *
 * The seed fills only what the cards need, so no seeded lot shows every section of the
 * detail page, and none shows what the page does with almost nothing. One example has
 * every field the page can show filled in. The other has only what the schema requires.
 *
 * They are added here, not in the seed, because the full example gives its bank an
 * auction-desk contact. That is a per-bank value, and dummy contact details under a
 * real bank's name must not reach a real database.
 */
async function addDetailExamples(db: ReturnType<typeof drizzle<typeof schema>>): Promise<void> {
  const [raipur] = await db.select({ id: cities.id }).from(cities).where(eq(cities.slug, 'raipur'));
  const [sbi] = await db.select({ id: banks.id }).from(banks).where(eq(banks.slug, 'state-bank-of-india'));
  const [union] = await db.select({ id: banks.id }).from(banks).where(eq(banks.slug, 'union-bank-of-india'));
  const [residential] = await db.select({ id: categories.id }).from(categories).where(eq(categories.slug, 'residential-auctions'));
  if (!raipur || !sbi || !union || !residential) throw new Error('demo data: detail examples need Raipur, SBI, Union Bank and the residential category');

  // --- Every field filled ---------------------------------------------------------------
  // Gated fields appear only to a signed-in viewer; signed out, the same page shows them locked.
  await db
    .update(banks)
    .set({ contactName: 'Authorised Officer, Demo Auction Desk', contactPhone: '000-0000-0000', contactEmail: 'auction-desk@demo.example' })
    .where(eq(banks.id, sbi.id));

  const [full] = await db
    .insert(listings)
    .values({
      referenceNo: 'DEMO-900001',
      slug: DETAIL_EXAMPLE_SLUGS.full,
      title: '3 BHK Apartment in Shankar Nagar, Raipur',
      description:
        'Example listing with every detail filled in, for testing the detail page. A third-floor 3 BHK apartment with two covered parking bays, a modular kitchen and a balcony facing the park. The society has a lift, power back-up and round-the-clock security. Sample data only: it does not describe a real auction.',
      assetType: 'residential',
      saleType: 'sarfaesi',
      status: 'published',
      categoryId: residential.id,
      bankId: sbi.id,
      cityId: raipur.id,
      addressLine: 'Flat 302, Tower B, Sunrise Residency, Shankar Nagar Main Road, Raipur, Chhattisgarh 492007',
      locality: 'Shankar Nagar',
      pincode: '492007',
      // Locality centre, not the building: the map must not give away the gated address.
      latitude: '21.251400',
      longitude: '81.660000',
      areaSqft: 1550,
      areaValue: '172.222',
      areaUnit: 'sqyd',
      buildingName: 'Sunrise Residency',
      attributes: exampleAttributes('residential'),
      borrowerName: 'Demo Borrower Enterprises Pvt. Ltd.',
      possessionType: 'physical',
      isFeatured: true,
      publishedAt: new Date(),
    })
    .returning({ id: listings.id });
  if (!full) return;

  const ist11am = (days: number) => {
    const date = daysFromNow(days);
    date.setUTCHours(5, 30, 0, 0);
    return date;
  };
  // An earlier auction that ended unsold at a higher reserve: fills the history and the price-drop badge.
  await db.insert(auctions).values({
    listingId: full.id,
    bankId: sbi.id,
    reservePricePaise: 6_200_000_00n,
    emdAmountPaise: 620_000_00n,
    bidIncrementPaise: 50_000_00n,
    startsAt: ist11am(-45),
    endsAt: new Date(ist11am(-45).getTime() + 2 * 3_600_000),
    emdDeadlineAt: ist11am(-47),
    noticeUrl: demoNoticeUrl('DEMO-900001-1'),
    sourceReference: 'SBI/SAMB/RPR/2026/0388 (demo)',
    lastVerifiedAt: daysFromNow(-46),
    publicContact: 'Authorised Officer, 000-0000-0000 (demo)',
    createdAt: daysFromNow(-60),
  });
  await db.insert(auctions).values({
    listingId: full.id,
    bankId: sbi.id,
    reservePricePaise: 5_580_000_00n,
    emdAmountPaise: 558_000_00n,
    bidIncrementPaise: 50_000_00n,
    startsAt: ist11am(12),
    endsAt: new Date(ist11am(12).getTime() + 2 * 3_600_000),
    emdDeadlineAt: ist11am(10),
    isReauction: true,
    noticeUrl: demoNoticeUrl('DEMO-900001'),
    sourceReference: 'SBI/SAMB/RPR/2026/0412 (demo)',
    lastVerifiedAt: daysFromNow(-1),
    publicContact: 'Authorised Officer, 000-0000-0000 (demo)',
  });

  await db.insert(listingImages).values(
    PROPERTY_IMAGES.slice(0, 6).map((url, position) => ({
      listingId: full.id,
      url,
      alt: `3 BHK Apartment in Shankar Nagar, Raipur, photograph ${position + 1}`,
      position,
    })),
  );

  const nearby: ReadonlyArray<readonly [category: 'connectivity' | 'hospital' | 'school' | 'restaurant' | 'banking', name: string, km: string, lat: string, lng: string]> = [
    ['connectivity', 'Raipur Junction Railway Station', '4.20', '21.258900', '81.632600'],
    ['connectivity', 'Swami Vivekananda Airport', '13.80', '21.180400', '81.738800'],
    ['hospital', 'Demo Multispeciality Hospital', '0.90', '21.255000', '81.664000'],
    ['hospital', 'Demo City Clinic', '1.60', '21.246000', '81.668000'],
    ['school', 'Demo Public School', '0.70', '21.249000', '81.655000'],
    ['school', 'Demo Convent Higher Secondary', '2.10', '21.262000', '81.671000'],
    ['restaurant', 'Demo Family Restaurant', '0.40', '21.252800', '81.662500'],
    ['restaurant', 'Demo Cafe', '1.10', '21.257000', '81.657000'],
    ['banking', 'State Bank of India ATM', '0.30', '21.252000', '81.661500'],
    ['banking', 'Demo Bank Branch', '1.30', '21.244000', '81.659000'],
  ];
  await db.insert(listingNearbyPlaces).values(
    nearby.map(([category, name, distanceKm, latitude, longitude], position) => ({
      listingId: full.id,
      category,
      name,
      distanceKm,
      latitude,
      longitude,
      position,
    })),
  );

  // --- Only what the schema requires ----------------------------------------------------
  // No category, locality, address, area, map, photographs, description, borrower or bank
  // contact, and an auction whose date the bank has not announced yet.
  const [minimal] = await db
    .insert(listings)
    .values({
      referenceNo: 'DEMO-900002',
      slug: DETAIL_EXAMPLE_SLUGS.minimal,
      title: 'Flat in Raipur',
      assetType: 'residential',
      saleType: 'sarfaesi',
      status: 'published',
      bankId: union.id,
      cityId: raipur.id,
      publishedAt: new Date(),
    })
    .returning({ id: listings.id });
  if (!minimal) return;

  await db.insert(auctions).values({
    listingId: minimal.id,
    bankId: union.id,
    reservePricePaise: 1_850_000_00n,
    emdAmountPaise: 185_000_00n,
  });
}

/**
 * One published listing per asset type, every field filled from `LISTING_EXAMPLES`, so
 * each type's details, map pin and gallery can be checked on the public page — and
 * compared with a draft made with the admin form's "Fill with example".
 */
async function addAssetTypeExamples(db: ReturnType<typeof drizzle<typeof schema>>): Promise<void> {
  const cityRows = await db.select({ id: cities.id, slug: cities.slug }).from(cities);
  const bankRows = await db.select({ id: banks.id }).from(banks).orderBy(banks.displayOrder);
  const categoryRows = await db.select({ id: categories.id, assetType: categories.assetType }).from(categories);

  for (const [index, [type, example]] of (Object.entries(LISTING_EXAMPLES) as Array<[AssetType, (typeof LISTING_EXAMPLES)[AssetType]]>).entries()) {
    const city = cityRows.find((row) => row.slug === example.citySlug);
    const bank = bankRows[index % bankRows.length];
    if (!city || !bank) throw new Error(`demo data: the ${type} example needs the city ${example.citySlug} and a bank`);

    const [row] = await db
      .insert(listings)
      .values({
        referenceNo: example.referenceNo,
        slug: example.slug,
        title: example.title,
        description: example.description,
        assetType: type,
        saleType: example.saleType,
        possessionType: example.possessionType,
        status: 'published',
        categoryId: categoryRows.find((category) => category.assetType === type)?.id ?? null,
        bankId: bank.id,
        cityId: city.id,
        addressLine: example.addressLine,
        locality: example.locality,
        pincode: example.pincode,
        latitude: example.latitude.toFixed(6),
        longitude: example.longitude.toFixed(6),
        areaValue: example.areaValue === null ? null : String(example.areaValue),
        areaUnit: example.areaUnit,
        areaSqft: example.areaValue === null ? null : Math.round(example.areaValue * { sqft: 1, sqyd: 9, acre: 43_560 }[example.areaUnit ?? 'sqft']),
        buildingName: example.buildingName,
        borrowerName: example.borrowerName,
        attributes: example.attributes,
        publishedAt: new Date(),
      })
      .returning({ id: listings.id });
    if (!row) continue;

    const startsAt = daysFromNow(10 + index);
    startsAt.setUTCHours(5, 30, 0, 0); // 11:00 in India
    await db.insert(auctions).values({
      listingId: row.id,
      bankId: bank.id,
      reservePricePaise: BigInt(example.reservePriceInr) * 100n,
      emdAmountPaise: BigInt(example.emdAmountInr) * 100n,
      bidIncrementPaise: BigInt(example.bidIncrementInr) * 100n,
      startsAt,
      endsAt: new Date(startsAt.getTime() + 2 * 3_600_000),
      emdDeadlineAt: new Date(startsAt.getTime() - 2 * DAY),
      noticeUrl: demoNoticeUrl(example.referenceNo),
      sourceReference: `${example.referenceNo} (demo)`,
      lastVerifiedAt: daysFromNow(-1),
    });

    await db.insert(listingImages).values(
      SAMPLE_PHOTOS_BY_ASSET_TYPE[type].map((url, position) => ({ listingId: row.id, url, alt: `${example.title}, photograph ${position + 1}`, position })),
    );
  }
}
