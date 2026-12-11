import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { SignUpForm } from '@/features/auth/components/sign-up-form';
import { firebaseWebConfig } from '@/lib/env';
import { logger } from '@/lib/logger';
import { getCurrentSession } from '@/server/auth/current-user';
import { getSignUpCities } from '@/server/services/catalog-service';

export const metadata: Metadata = {
  title: 'Create your account',
  robots: { index: false, follow: false },
};

export const dynamic = 'force-dynamic';

export default async function SignUpPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  if (await getCurrentSession()) redirect('/account');

  const { via } = await searchParams;
  // Suggestions are a convenience: sign-up must still work if the catalog cannot be read.
  const cities = await getSignUpCities().catch((error: unknown) => {
    logger.warn('sign_up.cities_unavailable', { error });
    return [];
  });

  return <SignUpForm firebase={firebaseWebConfig()} cities={cities} via={via === 'google' ? 'google' : undefined} />;
}
