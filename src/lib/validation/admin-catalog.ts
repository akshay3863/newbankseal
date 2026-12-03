import { z } from 'zod';
import { INDIAN_STATES } from '@/domain/listing';

/**
 * Admin forms for banks and cities (04: `/admin/banks`, `/admin/locations`).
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

/** Rendered as an `<img src>`; https only, no embedded credentials. */
const httpsUrl = z
  .string()
  .trim()
  .max(500)
  .url('Enter a full https:// link')
  .refine((value) => {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password;
  }, 'Use an https:// link');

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
  logoUrl: httpsUrl.nullable(),
  contactName: optionalText(120),
  contactPhone: phone,
  contactEmail: email,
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
    displayOrder: bankFields.displayOrder.default(0),
  })
  .strict();

export const updateBankSchema = z
  .object(bankFields)
  .partial()
  .strict()
  .refine((value) => Object.keys(value).length > 0, { message: 'Nothing to update' });

const cityFields = {
  name: z.string().trim().min(2, 'Enter the city name').max(120),
  state: z.enum(INDIAN_STATES, { errorMap: () => ({ message: 'Choose a state from the list' }) }),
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
  state: z.enum(INDIAN_STATES).optional(),
});

export const catalogIdParamSchema = z.object({ id: z.string().uuid() });

export type CreateBankInput = z.infer<typeof createBankSchema>;
export type UpdateBankInput = z.infer<typeof updateBankSchema>;
export type CreateCityInput = z.infer<typeof createCitySchema>;
export type UpdateCityInput = z.infer<typeof updateCitySchema>;
export type AdminCityQuery = z.infer<typeof adminCityQuerySchema>;
