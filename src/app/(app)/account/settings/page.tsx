import type { Metadata } from 'next';
import Link from 'next/link';
import { SectionPage } from '@/components/layout/section-page';
import { Card } from '@/components/ui/card';
import { PasswordForm, ProfileForm, SessionList } from '@/features/account/components/settings-forms';
import { requireSessionOrRedirect } from '@/server/auth/current-user';
import { getProfile, listSessions } from '@/server/services/account-security-service';

export const metadata: Metadata = { title: 'Settings' };

export default async function SettingsPage() {
  const session = await requireSessionOrRedirect('/account/settings');
  const [profile, sessions] = await Promise.all([getProfile(session), listSessions(session)]);

  return (
    <SectionPage title="Settings">
      <div className="space-y-gap">
        <ProfileForm profile={profile} />
        <PasswordForm />
        <SessionList sessions={sessions} />
        <Card className="p-card text-sm text-ink-600">
          <h2 className="mb-2 text-h5 font-bold text-ink-900">Delete your account</h2>
          Write to the contact in our{' '}
          <Link href="/privacy" className="font-medium text-brand-600 hover:underline">
            Privacy Policy
          </Link>{' '}
          from {profile.email}, and we will delete your account and the data in it.
        </Card>
      </div>
    </SectionPage>
  );
}
