import { eq } from 'drizzle-orm';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { auditLogs, banks, categories, cities, listingImages, users } from '@/db/schema';
import { LISTING_IMAGE_POLICY } from '@/domain/media';
import { AppError } from '@/lib/errors';
import { createBankSchema, createCitySchema, updateBankSchema, updateCitySchema } from '@/lib/validation/admin-catalog';
import { adminUserQuerySchema } from '@/lib/validation/admin-user';
import type { SessionContext } from '@/server/auth/session';
import { createTestDb, type TestDb } from '@/test/db';
import { IDS, insertFixtures } from '@/test/fixtures';

/**
 * The rest of 02's admin services — banks, cities, users, listing images — and the
 * counter refresh, on PGlite with the real audit writer. Same harness as
 * `listing-admin-service.test.ts`.
 */

const state = vi.hoisted(() => ({ db: undefined as unknown as TestDb }));

vi.mock('@/db/client', () => ({
  get db() {
    return state.db;
  },
}));
vi.mock('@/db/transaction', () => ({
  withTransaction: (work: (tx: unknown) => Promise<unknown>) => state.db.transaction((tx) => work(tx)),
}));
vi.mock('next/cache', () => ({ revalidateTag: vi.fn() }));
vi.mock('@/lib/logger', () => ({ logger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));

const catalog = await import('./catalog-admin-service');
const media = await import('./listing-media-service');
const people = await import('./user-admin-service');
const { refreshCatalogCounters } = await import('@/server/services/catalog-service');
const { revalidateTag } = await import('next/cache');

const admin: SessionContext = {
  sessionId: 'sess-admin',
  persistent: false,
  user: { id: IDS.userA, email: 'admin@example.com', fullName: 'Admin', role: 'admin', status: 'active', emailVerifiedAt: null },
};
const buyer: SessionContext = { ...admin, user: { ...admin.user, id: IDS.userB, role: 'buyer' } };

let ids: Map<string, string>;

async function rejection(promise: Promise<unknown>): Promise<AppError> {
  const error = await promise.then(
    () => null,
    (caught: unknown) => caught,
  );
  if (!(error instanceof AppError)) throw new Error(`expected an AppError, got ${String(error)}`);
  return error;
}

const auditFor = (entityId: string) => state.db.select().from(auditLogs).where(eq(auditLogs.entityId, entityId));

beforeAll(async () => {
  state.db = await createTestDb();
  ids = await insertFixtures(state.db);
});

beforeEach(() => {
  vi.mocked(revalidateTag).mockClear();
});

describe('banks', () => {
  it('counts live published listings, not the cached counter', async () => {
    const list = await catalog.listAdminBanks(admin);
    // Fixtures: eight published SBI listings (drafts, closed, cancelled and deleted excluded), one HDFC.
    expect(list.map((bank) => [bank.slug, bank.listingCount])).toEqual([
      ['sbi', 8],
      ['hdfc-bank', 1],
    ]);
  });

  it('creates with a slug from the name, and refuses a duplicate name or slug', async () => {
    const bank = await catalog.createBank(admin, createBankSchema.parse({ name: 'Bank of Baroda', contactPhone: '+91 20 2612 3456' }));
    expect(bank).toMatchObject({ slug: 'bank-of-baroda', listingCount: 0, displayOrder: 0, contactPhone: '+91 20 2612 3456' });
    expect(revalidateTag).toHaveBeenCalledWith('catalog');
    expect((await auditFor(bank.id))[0]).toMatchObject({ action: 'bank.created', actorUserId: IDS.userA });

    const sameName = await rejection(catalog.createBank(admin, createBankSchema.parse({ name: 'STATE BANK OF INDIA' })));
    expect(sameName.status).toBe(409);
    expect(sameName.fieldErrors).toHaveProperty('name');
    const sameSlug = await rejection(catalog.createBank(admin, createBankSchema.parse({ name: 'SBI Capital', slug: 'sbi' })));
    expect(sameSlug.fieldErrors).toHaveProperty('slug');
  });

  it('updates fields but never the slug, and audits field names without values', async () => {
    const bank = (await catalog.listAdminBanks(admin)).find((entry) => entry.slug === 'sbi');
    expect(updateBankSchema.safeParse({ slug: 'state-bank' }).success).toBe(false);

    const updated = await catalog.updateBank(admin, bank!.id, updateBankSchema.parse({ contactEmail: 'desk@sbi.example', shortName: 'SBI' }));
    expect(updated).toMatchObject({ slug: 'sbi', shortName: 'SBI', contactEmail: 'desk@sbi.example' });
    const entry = (await auditFor(bank!.id)).find((row) => row.action === 'bank.updated');
    expect((entry?.metadata as { fields: string[] }).fields.sort()).toEqual(['contactEmail', 'shortName']);
    expect(JSON.stringify(entry?.metadata)).not.toContain('desk@');
    expect(revalidateTag).toHaveBeenCalledWith('listings');

    const clash = await rejection(catalog.updateBank(admin, bank!.id, updateBankSchema.parse({ name: 'HDFC Bank' })));
    expect(clash.status).toBe(409);
    const missing = await rejection(
      catalog.updateBank(admin, '99999999-0000-4000-8000-000000000000', updateBankSchema.parse({ shortName: 'X' })),
    );
    expect(missing.status).toBe(404);
  });

  it('is closed to buyers', async () => {
    expect((await rejection(catalog.listAdminBanks(buyer))).code).toBe('FORBIDDEN');
    expect((await rejection(catalog.createBank(buyer, createBankSchema.parse({ name: 'Bank X' })))).code).toBe('FORBIDDEN');
  });
});

describe('cities', () => {
  it('takes states from the fixed list only', () => {
    expect(createCitySchema.safeParse({ name: 'Nagpur', state: 'Maharastra' }).success).toBe(false);
    expect(createCitySchema.safeParse({ name: 'Nagpur', state: 'Maharashtra' }).success).toBe(true);
  });

  it('puts the state in the slug of a second city with the same name, and refuses a true duplicate', async () => {
    const first = await catalog.createCity(admin, createCitySchema.parse({ name: 'Aurangabad', state: 'Maharashtra' }));
    expect(first.slug).toBe('aurangabad');
    const second = await catalog.createCity(admin, createCitySchema.parse({ name: 'Aurangabad', state: 'Bihar', isPopular: true }));
    expect(second).toMatchObject({ slug: 'aurangabad-bihar', isPopular: true, listingCount: 0 });

    const again = await rejection(catalog.createCity(admin, createCitySchema.parse({ name: 'aurangabad', state: 'Maharashtra' })));
    expect(again.status).toBe(409);
    expect((await auditFor(second.id))[0]).toMatchObject({ action: 'location.created', metadata: { slug: 'aurangabad-bihar', state: 'Bihar' } });
  });

  it('filters, updates, and refuses a rename onto an existing city', async () => {
    const maharashtra = await catalog.listAdminCities(admin, { state: 'Maharashtra' });
    expect(maharashtra.map((city) => city.slug).sort()).toEqual(['aurangabad', 'pune']);
    expect(maharashtra.find((city) => city.slug === 'pune')?.listingCount).toBe(8);

    const pune = maharashtra.find((city) => city.slug === 'pune')!;
    const popular = await catalog.updateCity(admin, pune.id, updateCitySchema.parse({ isPopular: true }));
    expect(popular).toMatchObject({ isPopular: true, slug: 'pune' });

    const clash = await rejection(catalog.updateCity(admin, pune.id, updateCitySchema.parse({ name: 'Aurangabad' })));
    expect(clash.status).toBe(409);
    expect((await rejection(catalog.listAdminCities(buyer, {}))).code).toBe('FORBIDDEN');
  });
});

describe('users', () => {
  it('lists users without any credential field, and searches by email or name', async () => {
    await state.db.update(users).set({ lockedUntil: new Date(Date.now() + 3_600_000) }).where(eq(users.id, IDS.userB));

    const page = await people.listAdminUsers(admin, adminUserQuerySchema.parse({}));
    expect(page.total).toBe(2);
    for (const row of page.items) {
      expect(Object.keys(row).sort()).toEqual(
        ['createdAt', 'email', 'emailVerified', 'fullName', 'id', 'lastLoginAt', 'locked', 'role', 'status'].sort(),
      );
    }
    expect(page.items.find((row) => row.id === IDS.userB)?.locked).toBe(true);

    const found = await people.listAdminUsers(admin, adminUserQuerySchema.parse({ q: 'User 1' }));
    expect(found.items.map((row) => row.id)).toEqual([IDS.userB]);
    expect((await people.listAdminUsers(admin, adminUserQuerySchema.parse({ q: '%' }))).total).toBe(0);
    expect((await rejection(people.listAdminUsers(buyer, adminUserQuerySchema.parse({})))).code).toBe('FORBIDDEN');
  });
});

describe('listing images', () => {
  const asset = (listingId: string, name: string) => ({
    publicId: `${LISTING_IMAGE_POLICY.folder}/${listingId}/${name}`,
    secureUrl: `https://res.cloudinary.com/demo/image/upload/v1/${LISTING_IMAGE_POLICY.folder}/${listingId}/${name}.jpg`,
    width: 1600,
    height: 1200,
  });

  it('attaches only assets uploaded for this listing, once each, after the existing images', async () => {
    const listingId = ids.get('three-events')!;
    const otherId = ids.get('undated')!;

    expect((await rejection(media.attachListingImage(admin, listingId, asset(otherId, 'a')))).status).toBe(422);
    const offsite = { ...asset(listingId, 'a'), secureUrl: 'https://evil.example/a.jpg' };
    expect((await rejection(media.attachListingImage(admin, listingId, offsite))).status).toBe(422);

    const images = await media.attachListingImage(admin, listingId, asset(listingId, 'front'), 'Front elevation');
    expect(images.map((image) => image.position)).toEqual([0, 1]);
    expect(images[1]).toMatchObject({ alt: 'Front elevation', width: 1600, cloudinaryPublicId: asset(listingId, 'front').publicId });
    // A published listing: the cached rails must be dropped.
    expect(revalidateTag).toHaveBeenCalledWith('listings');

    expect((await rejection(media.attachListingImage(admin, listingId, asset(listingId, 'front')))).status).toBe(409);
  });

  it('stops at the per-listing cap', async () => {
    const listingId = ids.get('status-draft')!;
    for (let n = 1; n < LISTING_IMAGE_POLICY.maxImagesPerListing; n += 1) {
      await media.attachListingImage(admin, listingId, asset(listingId, `img-${n}`));
    }
    const full = await rejection(media.attachListingImage(admin, listingId, asset(listingId, 'one-too-many')));
    expect(full.status).toBe(409);
  });

  it('moves an image, closing up the rest, and edits its description', async () => {
    const listingId = ids.get('reauction')!;
    await media.attachListingImage(admin, listingId, asset(listingId, 'b'));
    const three = await media.attachListingImage(admin, listingId, asset(listingId, 'c'));
    const [first, second, third] = three;

    const moved = await media.updateListingImage(admin, listingId, third!.id, { position: 0, alt: 'Kitchen' });
    expect(moved.map((image) => image.id)).toEqual([third!.id, first!.id, second!.id]);
    expect(moved.map((image) => image.position)).toEqual([0, 1, 2]);
    expect(moved[0]?.alt).toBe('Kitchen');

    const stored = await state.db.select().from(listingImages).where(eq(listingImages.listingId, listingId));
    expect(stored.sort((a, b) => a.position - b.position).map((row) => row.id)).toEqual(moved.map((image) => image.id));

    const entry = (await auditFor(listingId)).find((row) => row.action === 'listing.updated');
    expect(entry?.metadata).toEqual({ media: third!.id, fields: ['alt', 'position'] });

    const elsewhere = await rejection(media.updateListingImage(admin, ids.get('undated')!, third!.id, { alt: 'x' }));
    expect(elsewhere.status).toBe(404);
  });

  it('deletes, closes the gap, and hands back the asset to remove from Cloudinary', async () => {
    const listingId = ids.get('price-raised')!;
    const [seed, added] = await media.attachListingImage(admin, listingId, asset(listingId, 'z'));

    const afterSeed = await media.deleteListingImage(admin, listingId, seed!.id);
    // The fixture image predates Cloudinary: nothing to delete there.
    expect(afterSeed.removedPublicId).toBeNull();
    expect(afterSeed.images).toEqual([expect.objectContaining({ id: added!.id, position: 0 })]);

    const afterAdded = await media.deleteListingImage(admin, listingId, added!.id);
    expect(afterAdded).toEqual({ images: [], removedPublicId: asset(listingId, 'z').publicId });
    expect((await auditFor(added!.id)).map((row) => row.action)).toEqual(['media.uploaded', 'media.deleted']);
    expect((await rejection(media.deleteListingImage(buyer, listingId, added!.id))).code).toBe('FORBIDDEN');
  });
});

describe('counter refresh', () => {
  it('sets each counter to the live published count, and a second run changes nothing', async () => {
    const changed = await refreshCatalogCounters();
    expect(changed.cities).toBeGreaterThan(0);
    expect(revalidateTag).toHaveBeenCalledWith('catalog');

    const [pune] = await state.db.select().from(cities).where(eq(cities.slug, 'pune'));
    // The fixture counter said 9; eight are published and live.
    expect(pune?.listingCount).toBe(8);
    const [sbi] = await state.db.select().from(banks).where(eq(banks.slug, 'sbi'));
    expect(sbi?.listingCount).toBe(8);
    const [flat] = await state.db.select().from(categories).where(eq(categories.slug, 'flat'));
    expect(flat?.listingCount).toBe(9);

    vi.mocked(revalidateTag).mockClear();
    expect(await refreshCatalogCounters()).toEqual({ cities: 0, banks: 0, categories: 0 });
    expect(revalidateTag).not.toHaveBeenCalled();
  });
});
