import { asc, eq } from 'drizzle-orm';
import type { PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core';
import { fromPlainText } from '@/domain/rich-text';
import type * as schema from './schema';
import { articles, auctions, banks, categories, cities, jobs, listingImages, listings } from './schema';
import {
  buildSeedArticles,
  buildSeedListings,
  DEMO_DESCRIPTION,
  demoNoticeUrl,
  SEED_BANKS,
  SEED_CATEGORIES,
  SEED_CITIES,
  SEED_JOBS,
} from './seed-data';

/** Rupees to paise. Money is stored as an integer so it cannot drift. */
const toPaise = (rupees: number) => BigInt(Math.round(rupees * 100));

/** Any driver's database: Neon over HTTP for the CLI, PGlite for the demo. */
type SeedTarget = PgDatabase<PgQueryResultHKT, typeof schema>;

export async function insertSeedData(db: SeedTarget): Promise<void> {
  console.log('Seeding cities…');
  for (const city of SEED_CITIES) {
    await db
      .insert(cities)
      .values({
        slug: city.slug,
        name: city.name,
        state: city.state,
        isPopular: city.isPopular ? 1 : 0,
      })
      .onConflictDoUpdate({
        target: cities.slug,
        set: { name: city.name, state: city.state, isPopular: city.isPopular ? 1 : 0 },
      });
  }

  console.log('Seeding banks…');
  for (const bank of SEED_BANKS) {
    await db
      .insert(banks)
      .values({
        slug: bank.slug,
        name: bank.name,
        shortName: bank.shortName,
        displayOrder: bank.displayOrder,
        logoUrl: bank.logoUrl,
      })
      .onConflictDoUpdate({
        target: banks.slug,
        set: {
          name: bank.name,
          shortName: bank.shortName,
          displayOrder: bank.displayOrder,
          logoUrl: bank.logoUrl,
        },
      });
  }

  console.log('Seeding categories…');
  for (const category of SEED_CATEGORIES) {
    await db
      .insert(categories)
      .values({
        slug: category.slug,
        name: category.name,
        assetType: category.assetType,
        iconKey: category.iconKey,
        displayOrder: category.displayOrder,
      })
      .onConflictDoUpdate({
        target: categories.slug,
        set: {
          name: category.name,
          assetType: category.assetType,
          iconKey: category.iconKey,
          displayOrder: category.displayOrder,
        },
      });
  }

  console.log('Seeding listings…');
  const cityIds = toSlugMap(await db.select({ slug: cities.slug, id: cities.id }).from(cities));
  const bankIds = toSlugMap(await db.select({ slug: banks.slug, id: banks.id }).from(banks));
  const categoryIds = toSlugMap(await db.select({ slug: categories.slug, id: categories.id }).from(categories));

  for (const listing of buildSeedListings()) {
    const cityId = cityIds.get(listing.citySlug);
    const bankId = bankIds.get(listing.bankSlug);
    const categoryId = categoryIds.get(listing.categorySlug);

    if (!cityId || !bankId) {
      console.warn(`Skipping ${listing.referenceNo}: missing city or bank reference.`);
      continue;
    }

    // Upserted on the slug, the public key: a database seeded before the `DEMO-` prefix
    // existed has its rows renamed in place rather than colliding on the slug.
    const listingValues = {
      referenceNo: listing.referenceNo,
      title: listing.title,
      description: DEMO_DESCRIPTION,
      assetType: listing.assetType,
      saleType: listing.saleType,
      status: 'published' as const,
      cityId,
      bankId,
      categoryId: categoryId ?? null,
      locality: listing.locality,
      areaSqft: listing.areaSqft,
      isFeatured: listing.isFeatured,
      possessionType: listing.possessionType,
      previousReservePricePaise:
        listing.previousReservePriceInr === null ? null : toPaise(listing.previousReservePriceInr),
    };

    const [row] = await db
      .insert(listings)
      .values({ ...listingValues, slug: listing.slug, publishedAt: new Date(listing.publishedAt) })
      .onConflictDoUpdate({ target: listings.slug, set: { ...listingValues, updatedAt: new Date() } })
      .returning({ id: listings.id });

    if (!row) continue;

    // One auction event per demo lot. Re-runs update the first event in place instead of
    // stacking duplicates — the seed describes a state, it does not append history.
    const auctionValues = {
      bankId,
      reservePricePaise: toPaise(listing.reservePriceInr),
      emdAmountPaise: toPaise(listing.emdAmountInr),
      startsAt: new Date(listing.auctionStartsAt),
      isReauction: listing.isReauction,
      noticeUrl: demoNoticeUrl(listing.referenceNo),
      sourceReference: listing.referenceNo,
      updatedAt: new Date(),
    };
    const [existingAuction] = await db
      .select({ id: auctions.id })
      .from(auctions)
      .where(eq(auctions.listingId, row.id))
      .orderBy(asc(auctions.createdAt))
      .limit(1);
    if (existingAuction) {
      await db.update(auctions).set(auctionValues).where(eq(auctions.id, existingAuction.id));
    } else {
      await db.insert(auctions).values({ ...auctionValues, listingId: row.id });
    }

    // Replace the image set rather than accumulating duplicates on re-runs.
    await db.delete(listingImages).where(eq(listingImages.listingId, row.id));
    await db.insert(listingImages).values({
      listingId: row.id,
      url: listing.imageUrl,
      alt: listing.title,
      position: 0,
    });
  }

  console.log('Seeding articles…');
  for (const article of buildSeedArticles()) {
    await db
      .insert(articles)
      .values({
        kind: article.kind,
        slug: article.slug,
        title: article.title,
        excerpt: article.excerpt,
        content: fromPlainText(article.body),
        isDemo: true,
        coverImageUrl: article.coverImageUrl,
        readMinutes: article.readMinutes,
        publishedAt: new Date(article.publishedAt),
      })
      .onConflictDoUpdate({
        target: articles.slug,
        set: {
          title: article.title,
          excerpt: article.excerpt,
          content: fromPlainText(article.body),
          isDemo: true,
          coverImageUrl: article.coverImageUrl,
          publishedAt: new Date(article.publishedAt),
        },
      });
  }

  console.log('Seeding jobs…');
  for (const { body, salaryMinInr, salaryMaxInr, ...job } of SEED_JOBS) {
    const values = {
      ...job,
      content: fromPlainText(body),
      salaryMinPaise: toPaise(salaryMinInr),
      salaryMaxPaise: toPaise(salaryMaxInr),
      isDemo: true,
    };
    await db
      .insert(jobs)
      .values({ ...values, publishedAt: new Date() })
      .onConflictDoUpdate({ target: jobs.slug, set: values });
  }

  console.log('Seed complete.');
}

/** Build a slug -> id lookup from a reference-table query result. */
function toSlugMap(rows: Array<{ slug: string; id: string }>): Map<string, string> {
  return new Map(rows.map((row) => [row.slug, row.id]));
}
