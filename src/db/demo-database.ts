import 'server-only';

import { join } from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { eq } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { hashPassword } from '@/server/security/password';
import * as schema from './schema';
import { auctions, files, jobApplications, jobs, listingImages, listings, notificationPreferences, savedSearches, users, watchlistItems } from './schema';
import { insertSeedData } from './seed-run';
import { PROPERTY_IMAGES, demoNoticeUrl } from './seed-data';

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

  Object.assign(globalThis, {
    __bankSealDb: db,
    __bankSealDemoTransaction: (work: (tx: unknown) => Promise<unknown>) => db.transaction((tx) => work(tx)),
  });
  console.log(`\n  Demo data ready. Sign in with password "${DEMO_PASSWORD}" as:\n    ${DEMO_ADMIN}  (super admin)\n    ${DEMO_USER}  (user)\n`);
}

/** The seed is all published, upcoming lots. The admin and account screens need the rest. */
async function addDemoStates(db: ReturnType<typeof drizzle<typeof schema>>): Promise<void> {
  const passwordHash = await hashPassword(DEMO_PASSWORD);
  const account = { passwordHash, status: 'active' as const, emailVerifiedAt: new Date() };
  await db.insert(users).values({ ...account, email: DEMO_ADMIN, emailNormalized: DEMO_ADMIN, fullName: 'Demo Admin', role: 'admin' });
  const [buyer] = await db
    .insert(users)
    .values({ ...account, email: DEMO_USER, emailNormalized: DEMO_USER, fullName: 'Demo Buyer' })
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
