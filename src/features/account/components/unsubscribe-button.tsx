'use client';

import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { FormAlert } from '@/components/ui/form-alert';
import { useState } from 'react';
import { useApiRequest } from '@/lib/use-api-request';

export function UnsubscribeButton({ token, name }: { token: string; name: string }) {
  const { send, pending, error } = useApiRequest();
  const [done, setDone] = useState(false);

  async function stop() {
    if (await send(`/api/webhooks/unsubscribe?token=${encodeURIComponent(token)}`)) setDone(true);
  }

  return (
    <div aria-live="polite">
      <h1 className="text-h4 font-extrabold text-ink-900">{done ? 'Done' : `Stop ${name}?`}</h1>
      {done ? (
        <p className="mt-2 text-sm text-ink-500">
          You will get no more {name}.{' '}
          <Link href="/account/notifications" className="font-medium text-brand-600 hover:underline">
            Change your mind
          </Link>
        </p>
      ) : (
        <div className="mt-5">
          <FormAlert message={error} />
          <Button size="lg" disabled={pending} onClick={stop}>
            {pending ? 'Stopping…' : `Stop ${name}`}
          </Button>
        </div>
      )}
    </div>
  );
}
