import { eq } from 'drizzle-orm';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { auditLogs, listingImages, listings, users } from '@/db/schema';
import { LISTING_IMAGE_POLICY } from '@/domain/media';
import { AppError } from '@/lib/errors';
import {
  adminCityQuerySchema,
  createBankSchema,
  createBranchSchema,
  createCitySchema,
  updateBankSchema,
  updateBranchSchema,
  updateCitySchema,
} from '@/lib/validation/admin-catalog';
import { adminUserQuerySchema } from '@/lib/validation/admin-user';
import type { SessionContext } from '@/server/auth/session';
import { createTestDb, type TestDb } from '@/test/db';
import { IDS, insertFixtures } from '@/test/fixtures';

/**
 * The rest of 02's admin services — banks, cities, users, listing images — on PGlite with
 * the real audit writer. Same harness as `listing-admin-service.test.ts`.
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

describe('bank profile and branches', () => {
  it('takes only our own files as a logo, a six-digit PIN code and a state from the list', () => {
    const base = { name: 'Bank Y' };
    expect(createBankSchema.safeParse({ ...base, logoUrl: 'https://example.com/logo.png' }).success).toBe(false);
    expect(createBankSchema.safeParse({ ...base, logoUrl: '/files/0b7f7c5e-1d0a-4e43-9c55-2a5f1f6c9a10' }).success).toBe(true);
    expect(createBankSchema.safeParse({ ...base, logoUrl: '/images/banks/uco-bank.webp' }).success).toBe(true);
    expect(createBankSchema.safeParse({ ...base, pincode: '39500' }).success).toBe(false);
    expect(createBankSchema.safeParse({ ...base, state: 'Gujrat' }).success).toBe(false);
    expect(createBankSchema.parse({ ...base, state: '', pincode: '', website: '' })).toMatchObject({ state: null, pincode: null, website: null });
    expect(createBranchSchema.safeParse({ name: 'Vachhra', cityId: IDS.cityPune, ifsc: 'sbin0001234' }).success).toBe(true);
    expect(createBranchSchema.safeParse({ name: 'Vachhra', cityId: IDS.cityPune, ifsc: 'SBIN1001234' }).success).toBe(false);
  });

  it('keeps branches under their bank, puts the city in a repeated slug, and refuses a duplicate in one city', async () => {
    const first = await catalog.createBranch(admin, IDS.bankSbi, createBranchSchema.parse({ name: 'Ring Road', cityId: IDS.cityPune }));
    expect(first).toMatchObject({ slug: 'ring-road', cityName: 'Pune', state: 'Maharashtra', listingCount: 0 });
    const second = await catalog.createBranch(admin, IDS.bankSbi, createBranchSchema.parse({ name: 'Ring Road', cityId: IDS.cityChennai }));
    expect(second.slug).toBe('ring-road-chennai');
    // Another bank may reuse the slug.
    expect((await catalog.createBranch(admin, IDS.bankHdfc, createBranchSchema.parse({ name: 'Ring Road', cityId: IDS.cityPune }))).slug).toBe('ring-road');

    const again = await rejection(catalog.createBranch(admin, IDS.bankSbi, createBranchSchema.parse({ name: 'ring road', cityId: IDS.cityPune })));
    expect(again.status).toBe(409);

    // Reached through the wrong bank, a branch does not exist.
    expect((await rejection(catalog.getAdminBranch(admin, IDS.bankHdfc, first.id))).code).toBe('NOT_FOUND');
    expect((await rejection(catalog.updateBranch(admin, IDS.bankHdfc, first.id, updateBranchSchema.parse({ name: 'X Road' })))).code).toBe('NOT_FOUND');

    expect((await catalog.listAdminBranches(admin, IDS.bankSbi)).map((branch) => branch.slug)).toEqual(['ring-road', 'ring-road-chennai']);
    expect((await catalog.getAdminBank(admin, IDS.bankSbi)).branchCount).toBe(2);
    expect((await auditFor(first.id))[0]).toMatchObject({ action: 'branch.created' });
  });

  it('refuses to delete a branch or bank that a listing names, and deletes an unused one', async () => {
    const branch = await catalog.createBranch(admin, IDS.bankSbi, createBranchSchema.parse({ name: 'Camp', cityId: IDS.cityPune }));
    const [listing] = await state.db.select({ id: listings.id }).from(listings).where(eq(listings.bankId, IDS.bankSbi)).limit(1);
    await state.db.update(listings).set({ branchId: branch.id }).where(eq(listings.id, listing!.id));

    expect((await rejection(catalog.deleteBranch(admin, IDS.bankSbi, branch.id))).status).toBe(409);
    expect((await rejection(catalog.deleteBank(admin, IDS.bankSbi))).status).toBe(409);

    await state.db.update(listings).set({ branchId: null }).where(eq(listings.id, listing!.id));
    await catalog.deleteBranch(admin, IDS.bankSbi, branch.id);
    expect((await auditFor(branch.id)).map((row) => row.action)).toContain('branch.deleted');

    const empty = await catalog.createBank(admin, createBankSchema.parse({ name: 'Closing Bank' }));
    await catalog.createBranch(admin, empty.id, createBranchSchema.parse({ name: 'Only', cityId: IDS.cityPune }));
    await catalog.deleteBank(admin, empty.id);
    expect((await rejection(catalog.getAdminBank(admin, empty.id))).code).toBe('NOT_FOUND');
    expect((await auditFor(empty.id)).map((row) => row.action)).toContain('bank.deleted');
  });

  it('will not let a listing name another bank\'s branch', async () => {
    const hdfcBranch = (await catalog.listAdminBranches(admin, IDS.bankHdfc))[0]!;
    const [listing] = await state.db.select({ id: listings.id }).from(listings).where(eq(listings.bankId, IDS.bankSbi)).limit(1);
    await expect(state.db.update(listings).set({ branchId: hdfcBranch.id }).where(eq(listings.id, listing!.id))).rejects.toThrow();
  });

  it('is closed to buyers', async () => {
    expect((await rejection(catalog.listAdminBranches(buyer, IDS.bankSbi))).code).toBe('FORBIDDEN');
    expect((await rejection(catalog.deleteBank(buyer, IDS.bankHdfc))).code).toBe('FORBIDDEN');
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

  it('reads the "All states" choice as no filter', () => {
    expect(adminCityQuerySchema.parse({ state: 'none' }).state).toBeUndefined();
    expect(adminCityQuerySchema.safeParse({ state: 'Gujrat' }).success).toBe(false);
  });

  it('deletes a city only while no listing or branch is in it', async () => {
    const pune = (await catalog.listAdminCities(admin, { q: 'Pune' }))[0]!;
    expect(pune.totalListings).toBeGreaterThan(0);
    expect((await rejection(catalog.deleteCity(admin, pune.id))).status).toBe(409);

    const empty = await catalog.createCity(admin, createCitySchema.parse({ name: 'Vapi', state: 'Gujarat' }));
    expect(empty).toMatchObject({ totalListings: 0, branchCount: 0 });
    const branch = await catalog.createBranch(admin, IDS.bankHdfc, createBranchSchema.parse({ name: 'GIDC', cityId: empty.id }));
    expect((await catalog.getAdminCity(admin, empty.id)).branchCount).toBe(1);
    expect((await rejection(catalog.deleteCity(admin, empty.id))).status).toBe(409);

    await catalog.deleteBranch(admin, IDS.bankHdfc, branch.id);
    await catalog.deleteCity(admin, empty.id);
    expect((await rejection(catalog.getAdminCity(admin, empty.id))).code).toBe('NOT_FOUND');
    expect((await auditFor(empty.id)).map((row) => row.action)).toContain('location.deleted');
    expect((await rejection(catalog.deleteCity(buyer, pune.id))).code).toBe('FORBIDDEN');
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

  it('never lists or opens a super admin', async () => {
    await state.db.update(users).set({ role: 'admin' }).where(eq(users.id, IDS.userA));
    try {
      const page = await people.listAdminUsers(admin, adminUserQuerySchema.parse({}));
      expect(page.items.map((row) => row.id)).toEqual([IDS.userB]);
      expect(page.total).toBe(1);
      expect((await people.listAdminUsers(admin, adminUserQuerySchema.parse({ q: 'user0' }))).total).toBe(0);
      expect(await people.getAdminUserDetail(admin, IDS.userA)).toBeNull();
      expect((await people.getAdminUserDetail(admin, IDS.userB))?.id).toBe(IDS.userB);
    } finally {
      // The database is shared by the whole file.
      await state.db.update(users).set({ role: 'buyer' }).where(eq(users.id, IDS.userA));
    }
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
