'use client';

import { useState } from 'react';
import { Card } from '@/components/ui/card';
import { FormAlert } from '@/components/ui/form-alert';
import type { NotificationPreference } from '@/domain/account';
import { track } from '@/lib/analytics';
import { useApiRequest } from '@/lib/use-api-request';

const ALERTS = [
  {
    key: 'auctionReminders',
    title: 'Auction reminders',
    detail: 'An email the day before an auction starts, for properties you saved.',
  },
  {
    key: 'savedSearchDigests',
    title: 'New listings',
    detail: 'New auctions that match your saved searches. Each search has its own switch too.',
  },
  {
    key: 'announcements',
    title: 'News and offers',
    detail: 'Occasional news about Bank Seal. Notices about your account and the service are sent either way.',
  },
] as const;

/** Each switch saves by itself and goes back if it could not be saved. */
export function AlertSettings({ preference }: { preference: NotificationPreference }) {
  const { send, pending, error } = useApiRequest();
  const [values, setValues] = useState(preference);

  async function change(key: (typeof ALERTS)[number]['key'], on: boolean) {
    setValues((current) => ({ ...current, [key]: on }));
    const saved = await send('/api/me/notification-preferences', { method: 'PATCH', body: { [key]: on } });
    if (saved && on) track('alert_opt_in');
    if (!saved) setValues((current) => ({ ...current, [key]: !on }));
  }

  return (
    <>
      <FormAlert message={error} />
      <Card className="divide-y divide-border-subtle">
        {ALERTS.map((alert) => (
          <label key={alert.key} className="flex cursor-pointer items-start justify-between gap-4 p-card">
            <span>
              <span className="block text-sm font-semibold text-ink-900">{alert.title}</span>
              <span className="mt-1 block text-sm text-ink-500">{alert.detail}</span>
            </span>
            <input
              type="checkbox"
              role="switch"
              checked={values[alert.key]}
              disabled={pending}
              onChange={(event) => change(alert.key, event.target.checked)}
              className="mt-0.5 size-5 shrink-0 accent-brand-600"
            />
          </label>
        ))}
      </Card>
    </>
  );
}
