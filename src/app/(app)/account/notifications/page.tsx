import type { Metadata } from 'next';
import { SectionPage } from '@/components/layout/section-page';
import { AlertSettings } from '@/features/account/components/alert-settings';
import { requireSessionOrRedirect } from '@/server/auth/current-user';
import { getNotificationPreference } from '@/server/services/account-service';

export const metadata: Metadata = { title: 'Email alerts' };

export default async function NotificationsPage() {
  const session = await requireSessionOrRedirect('/account/notifications');
  return (
    <SectionPage title="Email alerts" description="Both are off until you turn them on.">
      <AlertSettings preference={await getNotificationPreference(session)} />
    </SectionPage>
  );
}
