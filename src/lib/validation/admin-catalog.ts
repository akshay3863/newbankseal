import { z } from 'zod';
import { INDIAN_STATES } from '@/domain/listing';

/**
 * Admin forms for banks, their branches and cities (04: `/admin/banks`, `/admin/locations`).
 *
 * A slug can be given on create (otherwise the service derives it from the name) but
 * never changed afterwards: saved searches store bank and city slugs as filters, and
 * `/banks/[slug]` and `/cities/[slug]` are public URLs, so renaming the slug would
 * silently break both. The display name can change freely.
 */

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Keep this under ${max} characters`)
    .transform((value) => (value === '' ? null : value))
    .nullable();

const catalogSlug = z
  .string()
  .trim()
  .min(2, 'Use at least 2 characters')
  .max(80)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Use lower-case letters, digits and single hyphens');

/**
 * Rendered through `next/image`, which only serves hosts `next.config.ts` allows, so a logo
 * is one of our own files: an upload (`/files/<id>`) or a mark shipped in `public/images/banks`.
 * An arbitrary https link would pass validation and then break every page showing the bank.
 */
const logoPath = z
  .string()
  .trim()
  .max(500)
  .regex(/^(\/files\/[0-9a-f-]{36}|\/images\/banks\/[a-z0-9-]+\.(webp|png|jpg|svg))$/, 'Upload a logo');

/** Shown as a link, so https only and no embedded credentials. */
const website = z
  .string()
  .trim()
  .transform((value) => (value === '' ? null : value))
  .pipe(
    z
      .string()
      .max(200)
      .url('Enter a full https:// link')
      .refine((value) => {
        const url = new URL(value);
        return url.protocol === 'https:' && !url.username && !url.password;
      }, 'Use an https:// link')
      .nullable(),
  )
  .nullable();

const pincode = z
  .string()
  .trim()
  .transform((value) => (value === '' ? null : value))
  .pipe(z.string().regex(/^[1-9][0-9]{5}$/, 'Enter a 6-digit PIN code').nullable())
  .nullable();

/** An empty choice is "not given"; anything else must be a state from the list. */
const optionalState = z
  .string()
  .trim()
  .transform((value) => (value === '' ? null : value))
  .pipe(z.enum(INDIAN_STATES, { error: 'Choose a state from the list' }).nullable())
  .nullable();

/** Digits with the separators people actually type: `+91 20 2612 3456`, `020-26123456`. */
const phone = z
  .string()
  .trim()
  .transform((value) => (value === '' ? null : value))
  .pipe(
    z
      .string()
      .max(20, 'Keep the number under 20 characters')
      .regex(/^\+?[0-9][0-9 ()-]{5,}$/, 'Enter a phone number')
      .nullable(),
  )
  .nullable();

const email = z
  .string()
  .trim()
  .transform((value) => (value === '' ? null : value))
  .pipe(z.string().max(320).email('Enter an email address').nullable())
  .nullable();

const bankFields = {
  name: z.string().trim().min(2, 'Enter the bank name').max(160),
  shortName: optionalText(40),
  logoUrl: logoPath.nullable(),
  contactName: optionalText(120),
  contactPhone: phone,
  contactEmail: email,
  about: optionalText(600),
  website,
  addressLine: optionalText(240),
  city: optionalText(120),
  state: optionalState,
  pincode,
  /** `smallint`; lower sorts first in filters and on the homepage. */
  displayOrder: z.number().int().min(0).max(32_767),
};

export const createBankSchema = z
  .object({
    ...bankFields,
    slug: catalogSlug.optional(),
    shortName: bankFields.shortName.optional(),
    logoUrl: bankFields.logoUrl.optional(),
    contactName: bankFields.contactName.optional(),
    contactPhone: bankFields.contactPhone.optional(),
    contactEmail: bankFields.contactEmail.optional(),
    about: bankFields.about.optional(),
    website: bankFields.website.optional(),
    addressLine: bankFields.addressLine.optional(),
    city: bankFields.city.optional(),
    state: bankFields.state.optional(),
    pincode: bankFields.pincode.optional(),
    displayOrder: bankFields.displayOrder.default(0),
  })
  .strict();

export const updateBankSchema = z
  .object(bankFields)
  .partial()
  .strict()
  .refine((value) => Object.keys(value).length > 0, { message: 'Nothing to update' });

/** RBI's format: four letters for the bank, a zero, then six for the branch. */
const ifsc = z
  .string()
  .trim()
  .toUpperCase()
  .transform((value) => (value === '' ? null : value))
  .pipe(z.string().regex(/^[A-Z]{4}0[A-Z0-9]{6}$/, 'Enter an 11-character IFSC, like SBIN0001234').nullable())
  .nullable();

const branchFields = {
  name: z.string().trim().min(2, 'Enter the branch name').max(120),
  cityId: z.string().uuid('Choose a city'),
  ifsc,
  addressLine: optionalText(240),
  pincode,
  phone,
  email,
};

export const createBranchSchema = z
  .object({
    ...branchFields,
    slug: catalogSlug.optional(),
    ifsc: branchFields.ifsc.optional(),
    addressLine: branchFields.addressLine.optional(),
    pincode: branchFields.pincode.optional(),
    phone: branchFields.phone.optional(),
    email: branchFields.email.optional(),
  })
  .strict();

export const updateBranchSchema = z
  .object(branchFields)
  .partial()
  .strict()
  .refine((value) => Object.keys(value).length > 0, { message: 'Nothing to update' });

export const branchParamSchema = z.object({ id: z.string().uuid(), branchId: z.string().uuid() });

const cityFields = {
  name: z.string().trim().min(2, 'Enter the city name').max(120),
  state: z.enum(INDIAN_STATES, { error: 'Choose a state from the list' }),
  isPopular: z.boolean(),
};

export const createCitySchema = z
  .object({ ...cityFields, slug: catalogSlug.optional(), isPopular: cityFields.isPopular.default(false) })
  .strict();

export const updateCitySchema = z
  .object(cityFields)
  .partial()
  .strict()
  .refine((value) => Object.keys(value).length > 0, { message: 'Nothing to update' });

export const adminCityQuerySchema = z.object({
  q: z.string().trim().max(120).optional(),
  // The filter's "All states" choice submits as `none` (`NO_CHOICE`): Radix reserves ''.
  state: z.preprocess((value) => (value === 'none' || value === '' ? undefined : value), z.enum(INDIAN_STATES).optional()),
});

export const catalogIdParamSchema = z.object({ id: z.string().uuid() });

export type CreateBankInput = z.infer<typeof createBankSchema>;
export type UpdateBankInput = z.infer<typeof updateBankSchema>;
export type CreateBranchInput = z.infer<typeof createBranchSchema>;
export type UpdateBranchInput = z.infer<typeof updateBranchSchema>;
export type CreateCityInput = z.infer<typeof createCitySchema>;
export type UpdateCityInput = z.infer<typeof updateCitySchema>;
export type AdminCityQuery = z.infer<typeof adminCityQuerySchema>;
