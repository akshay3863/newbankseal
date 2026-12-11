'use client';

import Link from 'next/link';
import { BadgeCheck, Lock } from 'lucide-react';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { FormAlert } from '@/components/ui/form-alert';
import { FormCheckbox } from '@/components/ui/form-checkbox';
import { FormSelect } from '@/components/ui/form-select';
import { Input } from '@/components/ui/input';
import { INDIAN_STATES } from '@/domain/listing';
import { track } from '@/lib/analytics';
import { requestApi } from '@/lib/csrf-client';
import type { FirebaseWebConfig } from '@/lib/env';
import { clearFirebaseUser, currentGoogleProof, type GoogleProof } from '@/lib/firebase-client';
import { googleSignUpSchema, signUpSchema } from '@/lib/validation/auth';
import { PasswordInput } from './password-input';
import { PasswordStrength } from './password-strength';

const STATE_OPTIONS = INDIAN_STATES.map((state) => ({ value: state, label: state }));

export interface SignUpCity {
  name: string;
  state: string;
}

/**
 * Registration form. Mirrors the server schema; the route re-validates everything.
 *
 * Two ways in. The ordinary one asks for an email and password. `via="google"` is where
 * "Continue with Google" sends someone with no account yet: the email comes from Google
 * (proved by the token Firebase still holds in this browser) and there is no password.
 * Both ask for the same profile: a name, a mobile number, a state and a city.
 */
export function SignUpForm({
  firebase,
  cities,
  via,
}: {
  firebase: FirebaseWebConfig | null;
  cities: readonly SignUpCity[];
  via?: 'google';
}) {
  const [pending, setPending] = useState(false);
  const [password, setPassword] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});
  const [state, setState] = useState('');

  // Google mode: whose account this will be, read from Firebase rather than the URL.
  const [google, setGoogle] = useState<GoogleProof | null>(null);
  const [googleStatus, setGoogleStatus] = useState<'loading' | 'ready' | 'missing'>(via === 'google' ? 'loading' : 'ready');

  useEffect(() => {
    if (via !== 'google') return;
    if (!firebase) {
      setGoogleStatus('missing');
      return;
    }
    let live = true;
    currentGoogleProof(firebase)
      .then((proof) => {
        if (!live) return;
        setGoogle(proof);
        setGoogleStatus(proof ? 'ready' : 'missing');
      })
      .catch(() => live && setGoogleStatus('missing'));
    return () => {
      live = false;
    };
  }, [via, firebase]);

  const citySuggestions = useMemo(
    () => [...new Set(cities.filter((city) => !state || city.state === state).map((city) => city.name))],
    [cities, state],
  );

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;

    setFormError(null);
    setFieldErrors({});

    const formData = new FormData(event.currentTarget);
    const profile = {
      fullName: formData.get('fullName'),
      phone: formData.get('phone'),
      city: formData.get('city'),
      state: formData.get('state') || undefined,
      acceptTerms: formData.get('acceptTerms') === 'on',
      marketingOptIn: formData.get('marketingOptIn') === 'on',
    };

    const parsed =
      via === 'google'
        ? googleSignUpSchema.safeParse({ ...profile, googleToken: google?.idToken })
        : signUpSchema.safeParse({
            ...profile,
            email: formData.get('email'),
            password: formData.get('password'),
            confirmPassword: formData.get('confirmPassword'),
          });

    if (!parsed.success) {
      const errors = parsed.error.flatten().fieldErrors as Record<string, string[]>;
      if (errors.googleToken) {
        setGoogleStatus('missing');
        return;
      }
      setFieldErrors(errors);
      return;
    }

    setPending(true);
    try {
      const result = await requestApi<unknown>(
        via === 'google' ? '/api/auth/google/sign-up' : '/api/auth/sign-up',
        { method: 'POST', body: JSON.stringify(parsed.data) },
        { fallbackMessage: 'We could not create your account. Please try again.' },
      );

      if (result.error) {
        if (result.error.fieldErrors) setFieldErrors(result.error.fieldErrors);
        setFormError(result.error.message);
        return;
      }

      track('register', { method: via === 'google' ? 'google' : 'password' });
      // Firebase was only here to prove the Google address; the session is ours.
      if (firebase) await clearFirebaseUser(firebase);
      // A full load, so the root layout (header, saved listings) is rendered for this user.
      window.location.assign('/account');
    } catch {
      setFormError('We could not reach the server. Please check your connection and try again.');
    } finally {
      setPending(false);
    }
  }

  if (via === 'google' && googleStatus !== 'ready') {
    return (
      <>
        <SignUpHeader title="Finish creating your account" />
        {googleStatus === 'loading' ? (
          <p aria-live="polite" className="text-sm text-ink-500">
            Checking your Google sign-in…
          </p>
        ) : (
          <div aria-live="polite">
            <FormAlert message="Your Google sign-in has expired. Continue with Google again to finish creating your account." />
            <Button asChild size="lg" className="w-full">
              <Link href="/sign-in">Back to sign in</Link>
            </Button>
          </div>
        )}
      </>
    );
  }

  return (
    <>
      <SignUpHeader
        title={via === 'google' ? 'Finish creating your account' : 'Create your account'}
        description={
          via === 'google'
            ? 'One last step: add your mobile number and tell us where you are, so we can show you auctions near you.'
            : undefined
        }
      />

      <FormAlert message={formError} />

      <form method="post" onSubmit={onSubmit} noValidate className="space-y-5">
        <Field label="Full name" error={fieldErrors.fullName?.[0]} required>
          {(props) => (
            <Input
              {...props}
              name="fullName"
              autoComplete="name"
              maxLength={120}
              placeholder="Akshay Solanki"
              defaultValue={google?.name ?? undefined}
              required
            />
          )}
        </Field>

        {via === 'google' ? (
          // Shown, never sent: the server takes the address from Google's signed token, so
          // even an edited field could not change whose account this is.
          <Field label="Email address" hint="From your Google account. It cannot be changed here.">
            {(props) => (
              <div className="relative">
                <Input
                  {...props}
                  type="email"
                  value={google?.email ?? ''}
                  disabled
                  className="cursor-not-allowed bg-ink-50 pr-10 text-ink-600"
                />
                <Lock className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-ink-400" aria-hidden="true" />
              </div>
            )}
          </Field>
        ) : (
          <Field label="Email address" error={fieldErrors.email?.[0]} required>
            {(props) => (
              <Input
                {...props}
                name="email"
                type="email"
                autoComplete="username"
                inputMode="email"
                maxLength={320}
                placeholder="you@example.com"
                required
              />
            )}
          </Field>
        )}

        <Field label="Mobile number" hint="Used for auction updates." error={fieldErrors.phone?.[0]} required>
          {(props) => (
            <Input
              {...props}
              name="phone"
              type="tel"
              autoComplete="tel-national"
              inputMode="tel"
              maxLength={16}
              placeholder="98765 43210"
              required
            />
          )}
        </Field>

        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="State" error={fieldErrors.state?.[0]} required>
            {(props) => (
              <FormSelect
                {...props}
                name="state"
                options={STATE_OPTIONS}
                value={state}
                onValueChange={setState}
                placeholder="Choose your state"
              />
            )}
          </Field>

          <Field label="City" error={fieldErrors.city?.[0]} required>
            {(props) => (
              <Input
                {...props}
                name="city"
                autoComplete="address-level2"
                maxLength={80}
                placeholder="Pune"
                list="sign-up-cities"
                required
              />
            )}
          </Field>
        </div>
        {/* Suggestions only: the catalog has just the cities that have had auctions. */}
        <datalist id="sign-up-cities">
          {citySuggestions.map((name) => (
            <option key={name} value={name} />
          ))}
        </datalist>

        {via === 'google' ? null : (
          <>
            <Field label="Password" hint="At least 12 characters." error={fieldErrors.password?.[0]} required>
              {(props) => (
                <PasswordInput
                  {...props}
                  name="password"
                  autoComplete="new-password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  required
                />
              )}
            </Field>

            <PasswordStrength password={password} />

            <Field label="Confirm password" error={fieldErrors.confirmPassword?.[0]} required>
              {(props) => <PasswordInput {...props} name="confirmPassword" autoComplete="new-password" required />}
            </Field>
          </>
        )}

        <FormCheckbox
          name="acceptTerms"
          error={fieldErrors.acceptTerms?.[0]}
          label={
            <>
              I agree to the{' '}
              <Link href="/terms" className="font-medium text-brand-600 hover:underline">
                Terms
              </Link>{' '}
              and{' '}
              <Link href="/privacy" className="font-medium text-brand-600 hover:underline">
                Privacy Policy
              </Link>
              .
            </>
          }
        />

        <FormCheckbox name="marketingOptIn" label="Email me new listings that match my interests." />

        <Button type="submit" size="lg" className="mt-1 w-full" disabled={pending}>
          {pending ? 'Creating account…' : 'Create account'}
        </Button>
      </form>

      <p className="mt-6 border-t border-border-subtle pt-5 text-center text-sm text-ink-500">
        Already have an account?{' '}
        <Link href="/sign-in" className="font-semibold text-brand-600 underline-offset-2 hover:underline">
          Sign in
        </Link>
      </p>
    </>
  );
}

function SignUpHeader({ title, description }: { title: string; description?: string }) {
  return (
    <header className="mb-7">
      <span className="inline-flex items-center gap-1.5 rounded-full bg-success-soft px-2.5 py-1 text-2xs font-semibold tracking-wide text-success-500 uppercase">
        <BadgeCheck className="size-3" aria-hidden="true" />
        Free to join
      </span>
      <h1 className="mt-3.5 font-display text-h3 font-extrabold text-ink-900">{title}</h1>
      <p className="mt-2 text-sm leading-relaxed text-ink-500">
        {description ?? 'Track auctions, save listings and express interest on verified bank-seized assets.'}
      </p>
    </header>
  );
}
