'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { requestApi } from '@/lib/csrf-client';
import { useLinkToken } from '../use-link-token';
import { AuthHeading } from './auth-heading';
import { FormAlert } from '@/components/ui/form-alert';

/**
 * Confirm an email address. The token is used on a button press, never on page load: mail
 * scanners open links, and would otherwise spend it before its owner arrives.
 */
export function VerifyEmailPanel({ signedIn, verified }: { signedIn: boolean; verified: boolean }) {
  const router = useRouter();
  const token = useLinkToken();
  const [pending, setPending] = useState(false);
  const [outcome, setOutcome] = useState<'confirmed' | 'resent' | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function send(path: string, body: object | undefined, next: 'confirmed' | 'resent') {
    setPending(true);
    setError(null);
    try {
      const result = await requestApi<null>(path, { method: 'POST', body: body && JSON.stringify(body) });
      if (result.error) {
        setError(result.error.fieldErrors ? 'This link is not valid. Request a new one.' : result.error.message);
        return;
      }
      setOutcome(next);
      router.refresh();
    } catch {
      setError('We could not reach the server. Please check your connection and try again.');
    } finally {
      setPending(false);
    }
  }

  const resend = signedIn ? (
    <Button
      variant="outline"
      size="lg"
      className="w-full"
      disabled={pending}
      onClick={() => send('/api/auth/verify-email/resend', undefined, 'resent')}
    >
      Send a new link
    </Button>
  ) : (
    <p className="text-center text-sm text-ink-500">
      Need a new link?{' '}
      <Link href="/sign-in?next=/verify-email" className="font-semibold text-brand-600 underline-offset-2 hover:underline">
        Sign in
      </Link>{' '}
      and we will send one.
    </p>
  );

  // With a token in hand, always offer the button: the link may be for another account.
  if (outcome === 'confirmed' || (verified && token === '')) {
    return (
      <div role="status">
        <AuthHeading title="Email confirmed">Thank you. Your email address is confirmed.</AuthHeading>
        <Button asChild size="lg" className="w-full">
          <Link href={signedIn ? '/dashboard' : '/sign-in'}>{signedIn ? 'Go to your dashboard' : 'Sign in'}</Link>
        </Button>
      </div>
    );
  }

  if (outcome === 'resent') {
    return (
      <div role="status">
        <AuthHeading title="Check your email">A new link is on its way. It expires in 24 hours.</AuthHeading>
      </div>
    );
  }

  return (
    <>
      <AuthHeading title="Confirm your email">
        {token === '' ? 'Open the link we emailed you to confirm your address.' : 'Press the button to confirm this is your address.'}
      </AuthHeading>
      <FormAlert message={error} />
      <div className="space-y-5">
        {token === '' ? null : (
          <Button
            size="lg"
            className="w-full"
            disabled={pending || token === null}
            onClick={() => send('/api/auth/verify-email', { token }, 'confirmed')}
          >
            {pending ? 'Confirming…' : 'Confirm my email'}
          </Button>
        )}
        {token === '' || error ? resend : null}
      </div>
    </>
  );
}
