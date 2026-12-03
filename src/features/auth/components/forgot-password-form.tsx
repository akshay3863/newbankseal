'use client';

import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { requestApi } from '@/lib/csrf-client';
import { forgotPasswordSchema } from '@/lib/validation/auth';
import { AuthHeading } from './auth-heading';
import { FormAlert } from '@/components/ui/form-alert';

/**
 * Ask for a reset link. The confirmation reads the same whether or not the address has an
 * account, as the server's answer does.
 */
export function ForgotPasswordForm() {
  const [pending, setPending] = useState(false);
  const [sent, setSent] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [emailError, setEmailError] = useState<string>();

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setFormError(null);
    setEmailError(undefined);

    const parsed = forgotPasswordSchema.safeParse({ email: new FormData(event.currentTarget).get('email') });
    if (!parsed.success) {
      setEmailError(parsed.error.flatten().fieldErrors.email?.[0]);
      return;
    }

    setPending(true);
    try {
      const result = await requestApi('/api/auth/forgot-password', { method: 'POST', body: JSON.stringify(parsed.data) });
      if (result.error) setFormError(result.error.message);
      else setSent(true);
    } catch {
      setFormError('We could not reach the server. Please check your connection and try again.');
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      <div aria-live="polite">
        {sent ? (
          <AuthHeading title="Check your email">
            If that address has an account, a link to choose a new password is on its way. It expires in 30 minutes.
          </AuthHeading>
        ) : (
          <AuthHeading title="Forgot your password?">
            Enter the email address you signed up with and we will send you a link to choose a new one.
          </AuthHeading>
        )}
      </div>

      <FormAlert message={formError} />

      {sent ? null : (
        <form method="post" onSubmit={onSubmit} noValidate className="space-y-5">
          <Field label="Email address" error={emailError} required>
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
          <Button type="submit" size="lg" className="w-full" disabled={pending}>
            {pending ? 'Sending…' : 'Send reset link'}
          </Button>
        </form>
      )}

      <p className="mt-6 border-t border-border-subtle pt-5 text-center text-sm text-ink-500">
        <Link href="/sign-in" className="font-semibold text-brand-600 underline-offset-2 hover:underline">
          Back to sign in
        </Link>
      </p>
    </>
  );
}
