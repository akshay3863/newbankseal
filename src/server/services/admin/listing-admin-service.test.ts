import { and, eq } from 'drizzle-orm';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { auditLogs, listings, listingSlugRedirects } from '@/db/schema';
import { AppError } from '@/lib/errors';
import {
  createAdminListingSchema,
  createAuctionEventSchema,
  toIstInputValue,
  updateAdminListingSchema,
  updateAuctionEventSchema,
} from '@/lib/validation/admin-listing';
import type { SessionContext } from '@/server/auth/session';
import { createTestDb, type TestDb } from '@/test/db';
import { DUPLICATE_TITLE, IDS, insertFixtures } from '@/test/fixtures';

/**
 * 02's admin write service against PGlite: real SQL, real constraints, real transactions
 * and the real audit writer. Only the cache hook, the logger and the transaction factory
 * are swapped — the last for PGlite's own `transaction`, so the same `tx` code runs.
 *
 * The clock is real. Auctions are placed days away from it in either direction, so
 * which of them have started never depends on when the suite runs.
 */

const state = vi.hoisted(() => ({ db: undefined as unknown as TestDb, staleSlugReads: 0 }));

vi.mock('@/db/client', () => ({
  get db() {
    return state.db;
  },
}));
vi.mock('@/db/transaction', () => ({
  withTransaction: (work: (tx: unknown) => Promise<unknown>) => state.db.transaction((tx) => work(tx)),
}));
vi.mock('next/cache', () => ({ revalidateTag: vi.fn() }));
// Lets a test make the slug read stale, as when a concurrent create commits in between.
vi.mock('@/server/repositories/admin-listing-repository', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/server/repositories/admin-listing-repository')>();
  return {
    ...actual,
    findTakenSlugs: (...args: Parameters<typeof actual.findTakenSlugs>) => {
      if (state.staleSlugReads > 0) {
        state.staleSlugReads -= 1;
        return Promise.resolve(new Set<string>());
      }
      return actual.findTakenSlugs(...args);
    },
  };
});
vi.mock('@/lib/logger', () => ({ logger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));

const service = await import('./listing-admin-service');
const { revalidateTag } = await import('next/cache');
const { findRedirectedSlug, isPublicListingId } = await import('@/server/repositories/listing-repository');

const admin: SessionContext = {
  sessionId: 'sess-admin',
  persistent: false,
  user: { id: IDS.userA, email: 'admin@example.com', fullName: 'Admin', role: 'admin', status: 'active', emailVerifiedAt: null },
};
const buyer: SessionContext = { ...admin, user: { ...admin.user, id: IDS.userB, role: 'buyer' } };

const DAY = 86_400_000;
/** An IST `datetime-local` value `days` from now. */
const istIn = (days: number, hours = 0) => toIstInputValue(new Date(Date.now() + days * DAY + hours * 3_600_000));

const draftInput = (overrides: Record<string, unknown> = {}) =>
  createAdminListingSchema.parse({
    title: DUPLICATE_TITLE,
    assetType: 'residential',
    bankId: IDS.bankSbi,
    cityId: IDS.cityPune,
    locality: 'Kothrud',
    ...overrides,
  });

const auctionInput = (overrides: Record<string, unknown> = {}) =>
  createAuctionEventSchema.parse({
    reservePriceInr: 4_000_000,
    emdAmountInr: 400_000,
    startsAt: istIn(20),
    noticeUrl: 'https://example.com/demo-notice/admin',
    ...overrides,
  });

async function rejection(promise: Promise<unknown>): Promise<AppError> {
  const error = await promise.then(
    () => null,
    (caught: unknown) => caught,
  );
  if (!(error instanceof AppError)) throw new Error(`expected an AppError, got ${String(error)}`);
  return error;
}

async function auditRows(entityId: string) {
  return state.db.select().from(auditLogs).where(eq(auditLogs.entityId, entityId));
}

/** A draft that passes the publish checks. */
async function publishableDraft(title = 'Commercial Shop on FC Road') {
  const draft = await service.createListingDraft(admin, draftInput({ title, description: 'Ground-floor shop.' }));
  return service.addAuctionEvent(admin, draft.id, auctionInput());
}

beforeAll(async () => {
  state.db = await createTestDb();
  await insertFixtures(state.db);
});

beforeEach(() => {
  vi.mocked(revalidateTag).mockClear();
});

describe('permissions', () => {
  it('refuses a buyer and a signed-out caller on reads and writes', async () => {
    expect((await rejection(service.createListingDraft(buyer, draftInput()))).code).toBe('FORBIDDEN');
    expect((await rejection(service.listAdminListings(null, { sort: 'updated_desc', page: 1, perPage: 10 }))).code).toBe(
      'UNAUTHENTICATED',
    );
    const any = (await state.db.select({ id: listings.id }).from(listings).limit(1))[0]!.id;
    expect((await rejection(service.changeListingStatus(buyer, any, 'publish'))).code).toBe('FORBIDDEN');
  });
});

describe('create', () => {
  it('creates a draft with a generated slug and reference, and audits field names only', async () => {
    const draft = await service.createListingDraft(admin, draftInput({ borrowerName: 'R. Borrower' }));

    expect(draft.status).toBe('DRAFT');
    // The title already names the locality, so it is not repeated.
    expect(draft.slug).toBe('2-bhk-flat-in-kothrud-pune');
    expect(draft.referenceNo).toMatch(/^BS-[0-9A-HJKMNP-TV-Z]{8}$/);
    expect(draft.slugFrozen).toBe(false);
    expect(draft.publishBlockers).toEqual(['description_missing', 'auction_missing']);

    const [entry] = await auditRows(draft.id);
    expect(entry).toMatchObject({ action: 'listing.created', actorUserId: IDS.userA, entityType: 'listing' });
    expect(entry?.metadata).toMatchObject({ fields: expect.arrayContaining(['title', 'borrowerName']) });
    expect(JSON.stringify(entry?.metadata)).not.toContain('R. Borrower');
    // Nothing public changed.
    expect(revalidateTag).not.toHaveBeenCalled();
  });

  it('suffixes duplicate slugs, skipping any held by a redirect', async () => {
    const second = await service.createListingDraft(admin, draftInput());
    expect(second.slug).toBe('2-bhk-flat-in-kothrud-pune-2');

    const holder = (await state.db.select({ id: listings.id }).from(listings).limit(1))[0]!.id;
    await state.db.insert(listingSlugRedirects).values({ oldSlug: '2-bhk-flat-in-kothrud-pune-3', listingId: holder });

    const fourth = await service.createListingDraft(admin, draftInput());
    expect(fourth.slug).toBe('2-bhk-flat-in-kothrud-pune-4');
  });

  it('retries a create that lost the race for a slug, and gives up with a 409 after three', async () => {
    state.staleSlugReads = 1;
    const retried = await service.createListingDraft(admin, draftInput());
    expect(retried.slug).toBe('2-bhk-flat-in-kothrud-pune-5');

    state.staleSlugReads = 3;
    const error = await rejection(service.createListingDraft(admin, draftInput()));
    expect(error.status).toBe(409);
    state.staleSlugReads = 0;
  });

  it('answers unknown catalog ids with field errors, not a database error', async () => {
    const missing = '99999999-0000-4000-8000-000000000000';
    expect((await rejection(service.createListingDraft(admin, draftInput({ cityId: missing })))).fieldErrors).toHaveProperty(
      'cityId',
    );
    const error = await rejection(service.createListingDraft(admin, draftInput({ bankId: missing, categoryId: missing })));
    expect(error.status).toBe(422);
    expect(Object.keys(error.fieldErrors ?? {}).sort()).toEqual(['bankId', 'categoryId']);
  });

  it('stores the area as quoted and keeps the normalised figure in step with the unit', async () => {
    const draft = await service.createListingDraft(admin, draftInput({ title: 'Plot near Hinjewadi', areaValue: 100, areaUnit: 'sqyd' }));
    expect(draft).toMatchObject({ areaValue: 100, areaUnit: 'sqyd' });
    const sqft = async () => (await state.db.select().from(listings).where(eq(listings.id, draft.id)))[0]!.areaSqft;
    expect(await sqft()).toBe(900);

    await service.updateListing(admin, draft.id, updateAdminListingSchema.parse({ areaUnit: 'sqm' }));
    expect(await sqft()).toBe(1076);

    const error = await rejection(service.updateListing(admin, draft.id, updateAdminListingSchema.parse({ areaValue: null })));
    expect(error.fieldErrors).toHaveProperty('areaUnit');
  });
});

describe('asset details and map pin', () => {
  it('stores the details of the asset type and lists what is still missing', async () => {
    const draft = await service.createListingDraft(
      admin,
      draftInput({ title: '3 BHK Flat in Baner', attributes: { bedrooms: 3, furnishing: 'semi_furnished', facing: null } }),
    );
    expect(draft.attributes).toEqual({ bedrooms: 3, furnishing: 'semi_furnished' });
    expect(draft.gaps).toEqual(expect.arrayContaining(['images', 'location', 'details']));
  });

  it('refuses details that do not fit the type, under the field they belong to', async () => {
    const error = await rejection(
      service.updateListing(admin, (await service.createListingDraft(admin, draftInput({ title: 'Flat in Aundh, Pune' }))).id, {
        attributes: { bedrooms: 2.5, fuel: 'petrol' },
      }),
    );
    expect(error.fieldErrors).toHaveProperty(['attributes.bedrooms']);
    expect(error.fieldErrors).toHaveProperty(['attributes.fuel']);
  });

  it('clears the area, building and details that a new asset type does not have', async () => {
    const draft = await service.createListingDraft(
      admin,
      draftInput({ title: 'Flat that turns out to be a car', areaValue: 900, areaUnit: 'sqft', buildingName: 'Demo Towers', attributes: { bedrooms: 2 } }),
    );
    const car = await service.updateListing(admin, draft.id, updateAdminListingSchema.parse({ assetType: 'vehicle' }));
    expect(car).toMatchObject({ assetType: 'vehicle', areaValue: null, areaUnit: null, buildingName: null, attributes: {} });
    const [row] = await state.db.select().from(listings).where(eq(listings.id, draft.id));
    expect(row?.areaSqft).toBeNull();
    expect(row?.attributes).toEqual({});
  });

  it('rounds the pin to locality precision and refuses half a coordinate or a point abroad', async () => {
    const draft = await service.createListingDraft(admin, draftInput({ title: 'Flat in Kothrud with a pin', latitude: 18.507_391, longitude: 73.807_904 }));
    expect(draft).toMatchObject({ latitude: 18.507, longitude: 73.808 });
    expect(draft.gaps).not.toContain('location');

    const half = await rejection(service.updateListing(admin, draft.id, { latitude: null }));
    expect(half.fieldErrors).toHaveProperty('latitude');
    expect(updateAdminListingSchema.safeParse({ latitude: 51.5, longitude: -0.12 }).success).toBe(false);
  });
});

describe('publish', () => {
  it('lists every blocker, then publishes once they are cleared', async () => {
    const draft = await service.createListingDraft(admin, draftInput({ title: 'Warehouse in Chakan MIDC' }));

    const blocked = await rejection(service.changeListingStatus(admin, draft.id, 'publish'));
    expect(blocked.status).toBe(409);
    expect(blocked.fieldErrors?.publish).toHaveLength(2);

    await service.updateListing(admin, draft.id, updateAdminListingSchema.parse({ description: 'A warehouse.' }));
    await service.addAuctionEvent(admin, draft.id, auctionInput({ noticeUrl: null }));
    const noNotice = await rejection(service.changeListingStatus(admin, draft.id, 'publish'));
    expect(noNotice.fieldErrors?.publish).toEqual(["Link the bank's auction notice on the current auction event."]);

    const event = (await service.getAdminListing(admin, draft.id)).auctions[0]!;
    await service.updateAuctionEvent(
      admin,
      draft.id,
      event.id,
      updateAuctionEventSchema.parse({ noticeUrl: 'https://example.com/demo-notice/chakan' }),
    );

    const published = await service.changeListingStatus(admin, draft.id, 'publish');
    expect(published.status).toBe('PUBLISHED');
    expect(published.publishedAt).not.toBeNull();
    expect(published.slugFrozen).toBe(true);
    expect(await isPublicListingId(draft.id)).toBe(true);
    expect(revalidateTag).toHaveBeenCalledWith('listings');
  });

  it('treats a repeated action as a no-op and rejects transitions the lifecycle does not allow', async () => {
    const listing = await publishableDraft('Office Space in Baner');
    await service.changeListingStatus(admin, listing.id, 'publish');
    await service.changeListingStatus(admin, listing.id, 'publish');
    const published = (await auditRows(listing.id)).filter((row) => row.action === 'listing.published');
    expect(published).toHaveLength(1);

    const unpublished = await service.changeListingStatus(admin, listing.id, 'unpublish');
    expect(unpublished.status).toBe('DRAFT');
    expect(unpublished.slugFrozen).toBe(true);
    expect(await isPublicListingId(listing.id)).toBe(false);

    // DRAFT → CLOSED is not a transition; only a published listing can be closed.
    expect((await rejection(service.changeListingStatus(admin, listing.id, 'close'))).status).toBe(409);

    await service.changeListingStatus(admin, listing.id, 'cancel');
    expect((await rejection(service.changeListingStatus(admin, listing.id, 'publish'))).status).toBe(409);
    expect((await service.changeListingStatus(admin, listing.id, 'reinstate')).status).toBe('DRAFT');

    const actions = (await auditRows(listing.id)).map((row) => row.action);
    expect(actions).toEqual(
      expect.arrayContaining(['listing.unpublished', 'listing.cancelled', 'listing.reinstated']),
    );
    const cancelled = (await auditRows(listing.id)).find((row) => row.action === 'listing.cancelled');
    expect(cancelled?.metadata).toEqual({ from: 'DRAFT', to: 'CANCELLED' });
  });

  it('keeps a published listing publishable: no clearing its description', async () => {
    const listing = await publishableDraft('Showroom on Karve Road');
    await service.changeListingStatus(admin, listing.id, 'publish');
    const error = await rejection(service.updateListing(admin, listing.id, updateAdminListingSchema.parse({ description: '' })));
    expect(error.fieldErrors).toHaveProperty('description');
  });
});

describe('slugs', () => {
  it("follows a draft's title until first publish", async () => {
    const draft = await service.createListingDraft(admin, draftInput({ title: 'Row House in Aundh' }));
    expect(draft.slug).toBe('row-house-in-aundh-kothrud-pune');
    const renamed = await service.updateListing(admin, draft.id, updateAdminListingSchema.parse({ title: 'Row House in Aundh Annexe' }));
    expect(renamed.slug).toBe('row-house-in-aundh-annexe-kothrud-pune');
    expect(renamed.previousSlugs).toEqual([]);
  });

  it('freezes at first publish; a deliberate change leaves a redirect, and taking it back removes it', async () => {
    const listing = await publishableDraft('Villa in Koregaon Park');
    await service.changeListingStatus(admin, listing.id, 'publish');
    const original = listing.slug;

    const retitled = await service.updateListing(admin, listing.id, updateAdminListingSchema.parse({ title: 'Villa in KP' }));
    expect(retitled.slug).toBe(original);

    const moved = await service.updateListing(admin, listing.id, updateAdminListingSchema.parse({ slug: 'villa-koregaon-park-pune' }));
    expect(moved.slug).toBe('villa-koregaon-park-pune');
    expect(moved.previousSlugs).toEqual([original]);
    expect(await findRedirectedSlug(original)).toBe('villa-koregaon-park-pune');

    const back = await service.updateListing(admin, listing.id, updateAdminListingSchema.parse({ slug: original }));
    expect(back.slug).toBe(original);
    expect(back.previousSlugs).toEqual(['villa-koregaon-park-pune']);
    expect(await findRedirectedSlug(original)).toBeNull();
  });

  it("refuses another listing's slug, an old slug that redirects elsewhere, and reserved words", async () => {
    const listing = await service.createListingDraft(admin, draftInput({ title: 'Godown in Bhosari' }));
    for (const slug of ['three-events', '2-bhk-flat-in-kothrud-pune-3', 'ask']) {
      const error = await rejection(service.updateListing(admin, listing.id, updateAdminListingSchema.parse({ slug })));
      expect(error.fieldErrors, slug).toHaveProperty('slug');
    }
  });

  it('refuses a stale edit instead of overwriting the newer one', async () => {
    const draft = await service.createListingDraft(admin, draftInput({ title: 'Flat in Wakad Phase 2' }));
    await service.updateListing(admin, draft.id, updateAdminListingSchema.parse({ description: 'First edit.' }));
    const stale = updateAdminListingSchema.parse({ description: 'Second edit.', expectedUpdatedAt: draft.updatedAt });
    expect((await rejection(service.updateListing(admin, draft.id, stale))).status).toBe(409);
  });
});

describe('auction events', () => {
  it('marks a re-offer after an ended event as a re-auction and never edits the old one', async () => {
    const draft = await service.createListingDraft(admin, draftInput({ title: 'Bungalow in Model Colony', description: 'x' }));
    await service.addAuctionEvent(
      admin,
      draft.id,
      auctionInput({ reservePriceInr: 5_000_000, startsAt: istIn(-10), endsAt: istIn(-10, 3) }),
    );
    const detail = await service.addAuctionEvent(admin, draft.id, auctionInput({ reservePriceInr: 4_500_000 }));

    const [ended, reoffer] = detail.auctions;
    expect(ended).toMatchObject({ status: 'ENDED', reservePriceInr: 5_000_000, termsLocked: true, isReauction: false });
    expect(reoffer).toMatchObject({ status: 'UPCOMING', reservePriceInr: 4_500_000, termsLocked: false, isReauction: true });
    expect(detail.displayAuctionId).toBe(reoffer!.id);

    // The ended event's terms are history; its provenance can still be corrected.
    const locked = await rejection(
      service.updateAuctionEvent(admin, draft.id, ended!.id, updateAuctionEventSchema.parse({ reservePriceInr: 4_000_000 })),
    );
    expect(locked.status).toBe(409);
    const corrected = await service.updateAuctionEvent(
      admin,
      draft.id,
      ended!.id,
      updateAuctionEventSchema.parse({ sourceReference: 'SBI/PUNE/2026/41' }),
    );
    expect(corrected.auctions[0]?.source?.reference).toBe('SBI/PUNE/2026/41');
    // Resubmitting an unchanged term alongside is not a change.
    await service.updateAuctionEvent(
      admin,
      draft.id,
      ended!.id,
      updateAuctionEventSchema.parse({ reservePriceInr: 5_000_000, publicContact: 'Branch manager, Model Colony' }),
    );

    expect((await rejection(service.cancelAuctionEvent(admin, draft.id, ended!.id))).status).toBe(409);
  });

  it('cancels an upcoming event once, then keeps it as read-only history', async () => {
    const draft = await service.createListingDraft(admin, draftInput({ title: 'Shop in Camp Area' }));
    const event = (await service.addAuctionEvent(admin, draft.id, auctionInput())).auctions[0]!;

    const cancelled = await service.cancelAuctionEvent(admin, draft.id, event.id);
    expect(cancelled.auctions[0]).toMatchObject({ status: 'CANCELLED', termsLocked: true });
    expect(cancelled.auctions[0]?.cancelledAt).not.toBeNull();
    await service.cancelAuctionEvent(admin, draft.id, event.id);
    expect((await auditRows(event.id)).filter((row) => row.action === 'auction.cancelled')).toHaveLength(1);

    const error = await rejection(
      service.updateAuctionEvent(admin, draft.id, event.id, updateAuctionEventSchema.parse({ publicContact: 'x' })),
    );
    expect(error.status).toBe(409);
    expect(cancelled.publishBlockers).toContain('auction_missing');
  });

  it('checks merged terms on a partial update, and an event on another listing is a 404', async () => {
    const draft = await service.createListingDraft(admin, draftInput({ title: 'Flat in Kalyani Nagar' }));
    const event = (await service.addAuctionEvent(admin, draft.id, auctionInput({ startsAt: istIn(20), endsAt: istIn(20, 4) })))
      .auctions[0]!;

    const error = await rejection(
      service.updateAuctionEvent(admin, draft.id, event.id, updateAuctionEventSchema.parse({ endsAt: istIn(19) })),
    );
    expect(error.fieldErrors).toHaveProperty('endsAt');

    const other = await service.createListingDraft(admin, draftInput({ title: 'Flat in Viman Nagar' }));
    expect(
      (await rejection(service.updateAuctionEvent(admin, other.id, event.id, updateAuctionEventSchema.parse({ publicContact: 'x' }))))
        .status,
    ).toBe(404);
  });

  it("requires the bank's notice on every event of a published listing", async () => {
    const listing = await publishableDraft('Plot in Hadapsar');
    await service.changeListingStatus(admin, listing.id, 'publish');
    const error = await rejection(service.addAuctionEvent(admin, listing.id, auctionInput({ noticeUrl: null })));
    expect(error.fieldErrors).toHaveProperty('noticeUrl');

    const event = listing.auctions[0]!;
    const cleared = await rejection(
      service.updateAuctionEvent(admin, listing.id, event.id, updateAuctionEventSchema.parse({ noticeUrl: null })),
    );
    expect(cleared.fieldErrors).toHaveProperty('noticeUrl');
  });

  it('refuses a verification date in the future', async () => {
    const draft = await service.createListingDraft(admin, draftInput({ title: 'Flat in Kharadi' }));
    const error = await rejection(service.addAuctionEvent(admin, draft.id, auctionInput({ lastVerifiedAt: istIn(2) })));
    expect(error.fieldErrors).toHaveProperty('lastVerifiedAt');
  });
});

describe('delete', () => {
  it('refuses a published listing, soft-deletes otherwise, and never frees the slug', async () => {
    const listing = await publishableDraft('Duplex in Sus Road');
    await service.changeListingStatus(admin, listing.id, 'publish');
    expect((await rejection(service.deleteListing(admin, listing.id))).status).toBe(409);

    await service.changeListingStatus(admin, listing.id, 'unpublish');
    await service.deleteListing(admin, listing.id);
    expect((await rejection(service.getAdminListing(admin, listing.id))).status).toBe(404);

    const again = await publishableDraft('Duplex in Sus Road');
    expect(again.slug).toBe(`${listing.slug}-2`);
    expect((await auditRows(listing.id)).map((row) => row.action)).toContain('listing.deleted');
  });
});

describe('admin reads', () => {
  it('lists drafts without auction events and filters by status', async () => {
    const page = await service.listAdminListings(admin, { status: 'DRAFT', q: 'Kothrud', sort: 'updated_desc', page: 1, perPage: 50 });
    expect(page.items.length).toBeGreaterThan(0);
    expect(page.items.every((row) => row.status === 'DRAFT')).toBe(true);
    const bare = page.items.find((row) => row.slug === '2-bhk-flat-in-kothrud-pune');
    expect(bare).toMatchObject({ auctionStatus: null, reservePriceInr: null, hasNotice: false, cityName: 'Pune' });
  });

  it('excludes soft-deleted rows and finds by reference number', async () => {
    const page = await service.listAdminListings(admin, { q: 'deleted-published', sort: 'updated_desc', page: 1, perPage: 50 });
    expect(page.total).toBe(0);
    const [row] = await state.db.select().from(listings).where(and(eq(listings.slug, 'three-events')));
    const byRef = await service.listAdminListings(admin, { q: row!.referenceNo, sort: 'updated_desc', page: 1, perPage: 50 });
    expect(byRef.items.map((item) => item.slug)).toEqual(['three-events']);
  });

  it('counts real rows for the dashboard', async () => {
    const stats = await service.getAdminListingStats(admin);
    const live = await state.db.select({ status: listings.status, deletedAt: listings.deletedAt }).from(listings);
    const expected = live.filter((row) => row.deletedAt === null);
    expect(Object.values(stats.byStatus).reduce((a, b) => a + b, 0)).toBe(expected.length);
    expect(stats.byStatus.PUBLISHED).toBe(expected.filter((row) => row.status === 'published').length);
    expect(Object.values(stats.publishedByAuctionStatus).reduce((a, b) => a + b, 0)).toBe(stats.byStatus.PUBLISHED);
  });
});
