import { z } from 'zod';
import { INDIAN_STATES } from '@/domain/listing';

/**
 * Input contracts for authentication.
 *
 * These schemas are the server's validation — the client reuses them for instant
 * feedback, but every route parses the raw body through them again. Client-side
 * validation is a convenience; it is never a control.
 */

/** Trim and lower-case so casing and stray whitespace can't create duplicate accounts. */
export const emailSchema = z
  .string()
  .trim()
  .min(3, 'Enter your email address')
  .max(320, 'Email address is too long')
  .email('Enter a valid email address')
  .transform((value) => value.toLowerCase());

/**
 * Length is the dominant factor in password strength, so the floor is 12 characters
 * with a generous ceiling. The hard cap matters: Argon2 will happily hash a 10 MB
 * string and burn a request worker doing it.
 */
export const passwordSchema = z
  .string()
  .min(12, 'Use at least 12 characters')
  .max(128, 'Password must be 128 characters or fewer')
  .refine((value) => value.trim() === value, 'Password cannot start or end with a space');

export const fullNameSchema = z
  .string()
  .trim()
  .min(2, 'Enter your full name')
  .max(120, 'Name is too long')
  // Letters, marks, spaces, hyphens and apostrophes only. Blocks control characters
  // and markup from reaching any surface that renders a name.
  .regex(/^[\p{L}\p{M}][\p{L}\p{M}\s'.-]*$/u, "Use letters, spaces, hyphens and apostrophes only");

/** Indian mobile numbers, optionally with a +91 prefix. */
export const phoneSchema = z
  .string()
  .trim()
  .transform((value) => value.replace(/[\s-]/g, ''))
  .pipe(z.string().regex(/^(\+91)?[6-9]\d{9}$/, 'Enter a valid 10-digit Indian mobile number'));

export const PASSWORD_CONTAINS_EMAIL = 'Password must not contain your email address';

/**
 * Sign-up checks this in its schema. A reset or password change doesn't carry the email
 * in its body, so the service checks it against the account instead.
 */
export function passwordContainsEmail(password: string, email: string): boolean {
  const localPart = email.toLowerCase().split('@')[0] ?? '';
  return localPart.length >= 4 && password.toLowerCase().includes(localPart);
}

/** `9876543210` or `+919876543210` as `+919876543210`: the form Firebase reports a number in. */
export function toE164India(phone: string): string {
  return phone.startsWith('+91') ? phone : `+91${phone}`;
}

export const stateSchema = z.enum(INDIAN_STATES, { error: 'Choose your state' });

export const citySchema = z
  .string()
  .trim()
  .min(2, 'Enter your city')
  .max(80, 'City name is too long')
  .regex(/^[\p{L}\p{M}][\p{L}\p{M}\s'.()-]*$/u, 'Use letters and spaces only');

/**
 * The ID token Firebase gives the browser once a Google sign-in completes. Only its shape
 * is checked here; `firebase-token.ts` verifies it.
 */
const firebaseTokenSchema = z.string().trim().min(100).max(4096).regex(/^[\w-]+\.[\w-]+\.[\w-]+$/);

/**
 * What every new account gives, however it signs in: a name, a mobile number and where
 * they are. The number is not verified (no SMS code is sent), so it is stored as given.
 */
const profileFields = {
  fullName: fullNameSchema,
  phone: phoneSchema.transform(toE164India),
  city: citySchema,
  state: stateSchema,
  acceptTerms: z.literal(true, {
    error: 'You must accept the terms to continue',
  }),
  marketingOptIn: z.boolean().optional().default(false),
};

export const signUpSchema = z
  .object({
    ...profileFields,
    email: emailSchema,
    password: passwordSchema,
    confirmPassword: z.string(),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  })
  .refine((data) => !passwordContainsEmail(data.password, data.email), {
    message: PASSWORD_CONTAINS_EMAIL,
    path: ['password'],
  });

/**
 * Finishing sign-up after "Continue with Google" found no account. The email and its
 * proof come from `googleToken`, never from a field the browser could edit, and there is
 * no password: the account signs in with Google, or sets one through "Forgot password".
 */
export const googleSignUpSchema = z.object({ ...profileFields, googleToken: firebaseTokenSchema }).strict();

/** "Continue with Google" on the sign-in page. */
export const googleSignInSchema = z
  .object({
    idToken: firebaseTokenSchema,
    next: z
      .string()
      .max(512)
      .optional()
      .transform((value) => (value && isSafeRedirectPath(value) ? value : undefined)),
  })
  .strict();

export const signInSchema = z.object({
  email: emailSchema,
  // No length or complexity rules on sign-in. Enforcing the policy here would only
  // tell an attacker what it is, and verification fails on a bad password regardless.
  password: z.string().min(1, 'Enter your password').max(128),
  // "Remember me". Off unless the box is ticked: a session that outlives the browser is
  // the riskier choice on a shared or borrowed computer, so the visitor has to opt in.
  rememberMe: z.boolean().optional().default(false),
  // Bounded and validated so it cannot become an open redirect: must be a site-relative
  // path, and anything protocol-relative or absolute is discarded rather than rejected.
  next: z
    .string()
    .max(512)
    .optional()
    .transform((value) => (value && isSafeRedirectPath(value) ? value : undefined)),
});

/**
 * A redirect target is only accepted when it is a single-slash-prefixed relative path.
 * `//evil.com` and `https://evil.com` are both rejected — the first is protocol-relative
 * and would leave the site, which is the classic open-redirect bug.
 */
export function isSafeRedirectPath(value: string): boolean {
  if (!value.startsWith('/')) return false;
  if (value.includes('\\')) return false;
  // Anywhere in the path, not just at the front: `/.//evil.com` resolves to the path
  // `//evil.com`, which becomes protocol-relative if anything re-reads it as a link.
  if ((value.split('?')[0] ?? '').includes('//')) return false;
  return /^\/[\w\-./?=&%+]*$/.test(value);
}

/** 32 random bytes in URL-safe base64: what `randomToken(32)` produces. */
const emailedToken = z.string().regex(/^[A-Za-z0-9_-]{43}$/, 'This link is not valid');

export const forgotPasswordSchema = z.object({ email: emailSchema }).strict();
export const verifyEmailSchema = z.object({ token: emailedToken }).strict();

/** Typed twice in the form; only the one value is sent. */
export const resetPasswordSchema = z.object({ token: emailedToken, password: passwordSchema }).strict();

export const changePasswordSchema = z
  .object({ currentPassword: z.string().min(1, 'Enter your current password').max(128), newPassword: passwordSchema })
  .strict()
  .refine((data) => data.currentPassword !== data.newPassword, {
    message: 'Choose a password you are not already using',
    path: ['newPassword'],
  });

/** Email is the sign-in identity and is not editable here. A blank phone clears it. */
export const updateProfileSchema = z
  .object({ fullName: fullNameSchema.optional(), phone: phoneSchema.or(z.literal('')).optional() })
  .strict()
  .refine((data) => Object.keys(data).length > 0, { message: 'Nothing to update' });

export const sessionIdParamSchema = z.object({ id: z.string().uuid() });

export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;
export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;
export type SignUpInput = z.infer<typeof signUpSchema>;
export type GoogleSignUpInput = z.infer<typeof googleSignUpSchema>;
export type GoogleSignInInput = z.infer<typeof googleSignInSchema>;
export type SignInInput = z.infer<typeof signInSchema>;

// Browse and listing-assistant schemas live in `./listing.ts`: this file belongs to the
// Auth workstream, and those belong to Data and public-UI work.
