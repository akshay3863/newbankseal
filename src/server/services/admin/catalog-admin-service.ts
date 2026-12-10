import 'server-only';

import type { AdminBank, AdminBranch, AdminCity, ListingFormOptions } from '@/domain/admin/catalog';
import { stateSlug } from '@/domain/listing';
import { isForeignKeyViolation, uniqueViolationOn } from '@/lib/database-error';
import { AppError, notFound, validationFailed } from '@/lib/errors';
import type {
  AdminCityQuery,
  CreateBankInput,
  CreateBranchInput,
  CreateCityInput,
  UpdateBankInput,
  UpdateBranchInput,
  UpdateCityInput,
} from '@/lib/validation/admin-catalog';
import { requirePermission } from '@/server/auth/rbac';
import type { SessionContext } from '@/server/auth/session';
import * as repo from '@/server/repositories/admin-catalog-repository';
import { auditAdmin, invalidatePublicCache, toSlug, type AdminContext } from './shared';

/**
 * Banks and cities (04: `/admin/banks`, `/admin/locations`).
 *
 * Slugs are set once, at creation, and never changed: saved searches store them as
 * filters and `/banks/[slug]`, `/cities/[slug]` are public URLs. Names can change.
 * A bank can be deleted only while no listing, of any status, names it: listings reference
 * it with `on delete restrict`, and an auction's history must keep its bank. Its branches
 * go with it. A city can be deleted only while no listing and no branch is in it.
 */

type Session = SessionContext | null;

/** A duplicate, reported against the field the admin can fix. */
function duplicate(field: string, message: string): AppError {
  return new AppError('CONFLICT', message, { expose: true, fieldErrors: { [field]: [message] } });
}

/** A delete refused because something still points at the row. */
function inUse(message: string): AppError {
  return new AppError('CONFLICT', message, { expose: true });
}

/** Choices for the listing form. */
export async function getListingFormOptions(session: Session): Promise<ListingFormOptions> {
  requirePermission(session, 'listing:create');
  const [bankRows, branchRows, cityRows, categoryRows] = await Promise.all([
    repo.findAdminBanks(),
    repo.findAllBranchOptions(),
    repo.findAdminCities({}),
    repo.findCategoryOptions(),
  ]);
  return {
    banks: bankRows.map((bank) => ({ value: bank.id, label: bank.name })),
    branches: branchRows.map((branch) => ({
      value: branch.id,
      label: `${branch.name} (${branch.cityName})`,
      bankId: branch.bankId,
      cityId: branch.cityId,
    })),
    cities: cityRows.map((city) => ({ value: city.id, label: city.name, state: city.state })),
    categories: categoryRows.map((category) => ({ value: category.id, label: category.name, assetType: category.assetType })),
  };
}

// --- Banks ----------------------------------------------------------------------------

export async function listAdminBanks(session: Session): Promise<AdminBank[]> {
  requirePermission(session, 'bank:manage');
  return repo.findAdminBanks();
}

export async function createBank(session: Session, input: CreateBankInput, context?: AdminContext): Promise<AdminBank> {
  requirePermission(session, 'bank:manage');
  const slug = input.slug ?? toSlug(input.name);
  if (!slug) throw validationFailed({ slug: ['Give this bank a URL slug'] });

  const clash = await repo.findBankClash({ name: input.name, slug });
  if (clash.name) throw duplicate('name', 'A bank with this name already exists.');
  if (clash.slug) throw duplicate('slug', 'That slug is already used by another bank.');

  let id: string;
  try {
    id = await repo.insertBank({ ...input, slug });
  } catch (error) {
    if (uniqueViolationOn(error) === 'banks_slug_key') throw duplicate('slug', 'That slug is already used by another bank.');
    throw error;
  }

  await auditAdmin(session, 'bank.created', { type: 'bank', id }, context, { slug });
  invalidatePublicCache('catalog');
  return found(await repo.findAdminBank(id));
}

export async function updateBank(
  session: Session,
  id: string,
  input: UpdateBankInput,
  context?: AdminContext,
): Promise<AdminBank> {
  requirePermission(session, 'bank:manage');
  if (input.name && (await repo.findBankClash({ name: input.name }, id)).name) {
    throw duplicate('name', 'A bank with this name already exists.');
  }
  if (!(await repo.updateBankRow(id, input))) throw notFound();

  // Contact fields are named, never their values: the desk's direct line is gated data.
  await auditAdmin(session, 'bank.updated', { type: 'bank', id }, context, { fields: Object.keys(input) });
  // Bank names appear on cached listing cards as well as in the filters.
  invalidatePublicCache('catalog', 'listings');
  return found(await repo.findAdminBank(id));
}

export async function getAdminBank(session: Session, id: string): Promise<AdminBank> {
  requirePermission(session, 'bank:manage');
  return found(await repo.findAdminBank(id));
}

export async function deleteBank(session: Session, id: string, context?: AdminContext): Promise<void> {
  requirePermission(session, 'bank:manage');
  const bank = found(await repo.findAdminBank(id));
  if (bank.totalListings > 0) throw inUse(`${bank.name} still has listings. Move or delete them first.`);

  try {
    if (!(await repo.deleteBankRow(id))) throw notFound();
  } catch (error) {
    // A listing saved between the check and the delete.
    if (isForeignKeyViolation(error)) throw inUse(`${bank.name} still has listings. Move or delete them first.`);
    throw error;
  }

  await auditAdmin(session, 'bank.deleted', { type: 'bank', id }, context, { slug: bank.slug, branches: bank.branchCount });
  invalidatePublicCache('catalog', 'listings');
}

// --- Branches -------------------------------------------------------------------------

/**
 * A branch is always reached through its bank: every read and write names both, so an
 * id from one bank's page can never edit another bank's branch.
 */

export async function listAdminBranches(session: Session, bankId: string): Promise<AdminBranch[]> {
  requirePermission(session, 'bank:manage');
  return repo.findAdminBranches(bankId);
}

export async function getAdminBranch(session: Session, bankId: string, id: string): Promise<AdminBranch> {
  requirePermission(session, 'bank:manage');
  return found(await repo.findAdminBranch(bankId, id));
}

/** The branch form's city choices. Each carries its state, so the form can ask for the state first. */
export async function getBranchCityOptions(session: Session): Promise<Array<{ value: string; label: string; state: string }>> {
  requirePermission(session, 'bank:manage');
  const rows = await repo.findAdminCities({});
  return rows.map((city) => ({ value: city.id, label: city.name, state: city.state }));
}

const BRANCH_NAME_TAKEN = 'This bank already has a branch with this name in this city.';
const BRANCH_SLUG_TAKEN = 'Another branch of this bank already uses this page address.';

export async function createBranch(
  session: Session,
  bankId: string,
  input: CreateBranchInput,
  context?: AdminContext,
): Promise<AdminBranch> {
  requirePermission(session, 'bank:manage');
  found(await repo.findAdminBank(bankId));
  const citySlug = await repo.findCitySlug(input.cityId);
  if (!citySlug) throw validationFailed({ cityId: ['Choose a city from the list'] });

  if ((await repo.findBranchClash(bankId, { name: input.name, cityId: input.cityId })).name) {
    throw duplicate('name', BRANCH_NAME_TAKEN);
  }

  // "Ring Road" exists in many cities: the second one gets its city in the slug.
  let slug = input.slug;
  if (!slug) {
    const base = toSlug(input.name);
    if (!base) throw validationFailed({ slug: ['Give this branch a page address'] });
    slug = (await repo.findBranchClash(bankId, { slug: base })).slug ? `${base}-${citySlug}` : base;
  }
  if ((await repo.findBranchClash(bankId, { slug })).slug) throw duplicate('slug', BRANCH_SLUG_TAKEN);

  let id: string;
  try {
    id = await repo.insertBranch({ ...input, bankId, slug });
  } catch (error) {
    if (uniqueViolationOn(error) === 'bank_branches_bank_slug_key') throw duplicate('slug', BRANCH_SLUG_TAKEN);
    throw error;
  }

  await auditAdmin(session, 'branch.created', { type: 'bank_branch', id }, context, { bankId, slug });
  invalidatePublicCache('catalog');
  return found(await repo.findAdminBranch(bankId, id));
}

export async function updateBranch(
  session: Session,
  bankId: string,
  id: string,
  input: UpdateBranchInput,
  context?: AdminContext,
): Promise<AdminBranch> {
  requirePermission(session, 'bank:manage');
  const current = found(await repo.findAdminBranch(bankId, id));
  if (input.cityId !== undefined && !(await repo.findCitySlug(input.cityId))) {
    throw validationFailed({ cityId: ['Choose a city from the list'] });
  }
  if (input.name !== undefined || input.cityId !== undefined) {
    const clash = await repo.findBranchClash(bankId, { name: input.name ?? current.name, cityId: input.cityId ?? current.cityId }, id);
    if (clash.name) throw duplicate('name', BRANCH_NAME_TAKEN);
  }
  if (!(await repo.updateBranchRow(bankId, id, input))) throw notFound();

  await auditAdmin(session, 'branch.updated', { type: 'bank_branch', id }, context, { bankId, fields: Object.keys(input) });
  // A branch's city decides where its listings appear in the tree.
  invalidatePublicCache('catalog', 'listings');
  return found(await repo.findAdminBranch(bankId, id));
}

export async function deleteBranch(session: Session, bankId: string, id: string, context?: AdminContext): Promise<void> {
  requirePermission(session, 'bank:manage');
  const branch = found(await repo.findAdminBranch(bankId, id));
  const message = `${branch.name} still has listings. Move them to another branch first.`;
  if (branch.listingCount > 0) throw inUse(message);

  try {
    if (!(await repo.deleteBranchRow(bankId, id))) throw notFound();
  } catch (error) {
    if (isForeignKeyViolation(error)) throw inUse(message);
    throw error;
  }

  await auditAdmin(session, 'branch.deleted', { type: 'bank_branch', id }, context, { bankId, slug: branch.slug });
  invalidatePublicCache('catalog', 'listings');
}

// --- Cities ---------------------------------------------------------------------------

export async function listAdminCities(session: Session, query: AdminCityQuery): Promise<AdminCity[]> {
  requirePermission(session, 'location:manage');
  return repo.findAdminCities(query);
}

/**
 * Indian city names repeat across states — there is an Aurangabad in Maharashtra and
 * one in Bihar. The second one gets its state in the slug; the same name twice in one
 * state is a duplicate.
 */
export async function createCity(session: Session, input: CreateCityInput, context?: AdminContext): Promise<AdminCity> {
  requirePermission(session, 'location:manage');

  const existing = await repo.findCityClash({ name: input.name });
  if (existing.sameName.some((city) => city.state === input.state)) {
    throw duplicate('name', `${input.name} is already listed in ${input.state}.`);
  }

  let slug = input.slug;
  if (!slug) {
    const base = toSlug(input.name);
    if (!base) throw validationFailed({ slug: ['Give this city a URL slug'] });
    slug = existing.sameName.length > 0 ? `${base}-${stateSlug(input.state)}` : base;
  }
  if ((await repo.findCityClash({ slug })).slugTaken) {
    throw duplicate('slug', 'That slug is already used by another city.');
  }

  let id: string;
  try {
    id = await repo.insertCity({ name: input.name, state: input.state, slug, isPopular: input.isPopular ? 1 : 0 });
  } catch (error) {
    if (uniqueViolationOn(error) === 'cities_slug_key') throw duplicate('slug', 'That slug is already used by another city.');
    throw error;
  }

  await auditAdmin(session, 'location.created', { type: 'city', id }, context, { slug, state: input.state });
  invalidatePublicCache('catalog');
  return found(await repo.findAdminCity(id));
}

export async function updateCity(
  session: Session,
  id: string,
  input: UpdateCityInput,
  context?: AdminContext,
): Promise<AdminCity> {
  requirePermission(session, 'location:manage');

  const current = found(await repo.findAdminCity(id));
  const name = input.name ?? current.name;
  const state = input.state ?? current.state;
  if (input.name !== undefined || input.state !== undefined) {
    const { sameName } = await repo.findCityClash({ name }, id);
    if (sameName.some((city) => city.state === state)) throw duplicate('name', `${name} is already listed in ${state}.`);
  }

  const { isPopular, ...rest } = input;
  await repo.updateCityRow(id, { ...rest, ...(isPopular === undefined ? {} : { isPopular: isPopular ? 1 : 0 }) });

  await auditAdmin(session, 'location.updated', { type: 'city', id }, context, { fields: Object.keys(input) });
  // City and state names appear on cached listing cards and in the homepage's map.
  invalidatePublicCache('catalog', 'listings');
  return found(await repo.findAdminCity(id));
}

export async function getAdminCity(session: Session, id: string): Promise<AdminCity> {
  requirePermission(session, 'location:manage');
  return found(await repo.findAdminCity(id));
}

/** What still sits in a city, in words, or null when nothing does. */
function cityInUse(city: AdminCity): string | null {
  const parts = [
    city.totalListings > 0 ? (city.totalListings === 1 ? 'a listing' : `${city.totalListings} listings`) : null,
    city.branchCount > 0 ? (city.branchCount === 1 ? 'a bank branch' : `${city.branchCount} bank branches`) : null,
  ].filter(Boolean);
  return parts.length > 0 ? `${city.name} still has ${parts.join(' and ')}. Move them to another city first.` : null;
}

/**
 * Saved searches that name the city by slug are left as they are: they then match
 * nothing, the same as a search for a city with no auctions.
 */
export async function deleteCity(session: Session, id: string, context?: AdminContext): Promise<void> {
  requirePermission(session, 'location:manage');
  const city = found(await repo.findAdminCity(id));
  const blocked = cityInUse(city);
  if (blocked) throw inUse(blocked);

  try {
    if (!(await repo.deleteCityRow(id))) throw notFound();
  } catch (error) {
    if (isForeignKeyViolation(error)) throw inUse(`${city.name} is in use. Reload the page and try again.`);
    throw error;
  }

  await auditAdmin(session, 'location.deleted', { type: 'city', id }, context, { slug: city.slug, state: city.state });
  invalidatePublicCache('catalog', 'listings');
}

function found<T>(value: T | null): T {
  if (value === null) throw notFound();
  return value;
}
