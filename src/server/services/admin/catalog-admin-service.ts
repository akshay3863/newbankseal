import 'server-only';

import type { AdminBank, AdminCity, ListingFormOptions } from '@/domain/admin/catalog';
import { stateSlug } from '@/domain/listing';
import { uniqueViolationOn } from '@/lib/database-error';
import { AppError, notFound, validationFailed } from '@/lib/errors';
import type {
  AdminCityQuery,
  CreateBankInput,
  CreateCityInput,
  UpdateBankInput,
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
 * There is no delete: listings reference both with `on delete restrict`, and a bank
 * with no listings costs nothing to keep.
 */

type Session = SessionContext | null;

/** A duplicate, reported against the field the admin can fix. */
function duplicate(field: string, message: string): AppError {
  return new AppError('CONFLICT', message, { expose: true, fieldErrors: { [field]: [message] } });
}

/** Choices for the listing form. */
export async function getListingFormOptions(session: Session): Promise<ListingFormOptions> {
  requirePermission(session, 'listing:create');
  const [bankRows, cityRows, categoryRows] = await Promise.all([
    repo.findAdminBanks(),
    repo.findAdminCities({}),
    repo.findCategoryOptions(),
  ]);
  return {
    banks: bankRows.map((bank) => ({ value: bank.id, label: bank.name })),
    cities: cityRows.map((city) => ({ value: city.id, label: `${city.name}, ${city.state}` })),
    categories: categoryRows.map((category) => ({ value: category.id, label: category.name })),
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

function found<T>(value: T | null): T {
  if (value === null) throw notFound();
  return value;
}
