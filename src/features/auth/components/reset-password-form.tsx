'use client';

import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { requestApi } from '@/lib/csrf-client';
import { resetPasswordSchema } from '@/lib/validation/auth';
import { useLinkToken } from '../use-link-token';
import { AuthHeading } from './auth-heading';
import { FormAlert } from '@/components/ui/form-alert';
import { PasswordInput } from './password-input';
import { PasswordStrength } from './password-strength';

/** Choose a new password from an emailed link. Signing in afterwards is a separate step. */
export function ResetPasswordForm() {
  const token = useLinkToken();
  const [pending, setPending] = useState(false);
  const [done, setDone] = useState(false);
  const [password, setPassword] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setFormError(null);
    setFieldErrors({});

    const parsed = resetPasswordSchema.safeParse({ token, password });
    if (!parsed.success) {
      const errors = parsed.error.flatten().fieldErrors;
      setFieldErrors(errors);
      if (errors.token) setFormError('This link is not valid. Request a new one.');
      return;
    }
    if (new FormData(event.currentTarget).get('confirmPassword') !== password) {
      setFieldErrors({ confirmPassword: ['Passwords do not match'] });
      return;
    }

    setPending(true);
    try {
      const result = await requestApi<null>('/api/auth/reset-password', { method: 'POST', body: JSON.stringify(parsed.data) });
      if (result.error) {
        setFieldErrors(result.error.fieldErrors ?? {});
        setFormError(result.error.message);
      } else {
        setDone(true);
      }
    } catch {
      setFormError('We could not reach the server. Please check your connection and try again.');
    } finally {
      setPending(false);
    }
  }

  if (done) {
    return (
      <div role="status">
        <AuthHeading title="Password changed">
          You have been signed out on every device. Sign in with your new password to continue.
        </AuthHeading>
        <Button asChild size="lg" className="w-full">
          <Link href="/sign-in">Sign in</Link>
        </Button>
      </div>
    );
  }

  if (token === '') {
    return (
      <>
        <AuthHeading title="This link is incomplete">
          Open the link from your email again, or request a new one.
        </AuthHeading>
        <Button asChild size="lg" className="w-full">
          <Link href="/forgot-password">Request a new link</Link>
        </Button>
      </>
    );
  }

  return (
    <>
      <AuthHeading title="Choose a new password">This signs you out on every device.</AuthHeading>
      <FormAlert message={formError} />

      <form method="post" onSubmit={onSubmit} noValidate className="space-y-5">
        <Field label="New password" hint="At least 12 characters." error={fieldErrors.password?.[0]} required>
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
        <Field label="Confirm new password" error={fieldErrors.confirmPassword?.[0]} required>
          {(props) => <PasswordInput {...props} name="confirmPassword" autoComplete="new-password" required />}
        </Field>
        <Button type="submit" size="lg" className="w-full" disabled={pending || token === null}>
          {pending ? 'Saving…' : 'Save new password'}
        </Button>
      </form>

      <p className="mt-6 border-t border-border-subtle pt-5 text-center text-sm text-ink-500">
        Link expired?{' '}
        <Link href="/forgot-password" className="font-semibold text-brand-600 underline-offset-2 hover:underline">
          Request a new one
        </Link>
      </p>
    </>
  );
}
