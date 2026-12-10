import type { Metadata } from 'next';
import { SectionPage } from '@/components/layout/section-page';
import { AlertSettings } from '@/features/account/components/alert-settings';
import { PushSettings } from '@/features/account/components/push-settings';
import { requireSessionOrRedirect } from '@/server/auth/current-user';
import { getPushPublicKey } from '@/server/push';
import { getNotificationPreference } from '@/server/services/account-service';

export const metadata: Metadata = { title: 'Notifications' };

export default async function NotificationsPage() {
  const session = await requireSessionOrRedirect('/account/notifications');
  const pushKey = getPushPublicKey();
  return (
    <SectionPage title="Notifications" description="Every one is off until you turn it on.">
      <AlertSettings preference={await getNotificationPreference(session)} />
      {pushKey ? <PushSettings publicKey={pushKey} className="mt-gap" /> : null}
    </SectionPage>
  );
}
