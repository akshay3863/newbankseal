'use client';

import { useEffect, useState } from 'react';
import { Card } from '@/components/ui/card';
import { FormAlert } from '@/components/ui/form-alert';
import { requestApi } from '@/lib/csrf-client';

type State = 'loading' | 'unsupported' | 'blocked' | 'off' | 'on';

/** VAPID public keys are base64url; `subscribe` wants the raw bytes. */
function keyBytes(base64url: string): Uint8Array<ArrayBuffer> {
  const base64 = (base64url + '='.repeat((4 - (base64url.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(base64);
  const bytes = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i += 1) bytes[i] = raw.charCodeAt(i);
  return bytes;
}

const sameKey = (subscription: PushSubscription, key: Uint8Array) => {
  const current = subscription.options.applicationServerKey;
  if (!current) return false;
  const bytes = new Uint8Array(current);
  return bytes.length === key.length && bytes.every((byte, i) => byte === key[i]);
};

const supported = () =>
  typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

/**
 * Notifications on this browser. Per browser, not per account: turning them on here does
 * not turn them on on a phone. The browser asks its own question first, and a "Block"
 * there can only be undone in the browser's settings, so this says so rather than
 * offering a switch that cannot work.
 */
export function PushSettings({ publicKey, className }: { publicKey: string; className?: string }) {
  const [state, setState] = useState<State>('loading');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!supported()) return setState('unsupported');
    if (Notification.permission === 'denied') return setState('blocked');
    let live = true;
    navigator.serviceWorker
      .register('/sw.js')
      .then((registration) => registration.pushManager.getSubscription())
      .then((subscription) => {
        if (live) setState(subscription && Notification.permission === 'granted' ? 'on' : 'off');
      })
      .catch(() => live && setState('unsupported'));
    return () => {
      live = false;
    };
  }, []);

  async function turnOn() {
    const permission = await Notification.requestPermission();
    if (permission !== 'granted') {
      setState(permission === 'denied' ? 'blocked' : 'off');
      return;
    }
    const registration = await navigator.serviceWorker.ready;
    const key = keyBytes(publicKey);
    const existing = await registration.pushManager.getSubscription();
    // A subscription made with another key (the server's keys changed) cannot be reused.
    if (existing && !sameKey(existing, key)) await existing.unsubscribe();
    let subscription: PushSubscription;
    try {
      subscription =
        existing && sameKey(existing, key)
          ? existing
          : await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
    } catch {
      // The browser's own wording ("Registration failed - permission denied") means nothing
      // to a reader. It happens in private windows and where the push service is unreachable.
      throw new Error('This browser could not turn on notifications. Try a normal (not private) window, or another browser.');
    }

    const result = await requestApi('/api/me/push-subscriptions', { method: 'POST', body: JSON.stringify(subscription.toJSON()) });
    if (result.error) {
      await subscription.unsubscribe();
      throw new Error(result.error.message);
    }
    setState('on');
  }

  async function turnOff() {
    const registration = await navigator.serviceWorker.ready;
    const subscription = await registration.pushManager.getSubscription();
    if (subscription) {
      // Told to the server first: if that fails, the browser is still subscribed and the
      // switch still says so, rather than the server sending to a browser that thinks it's off.
      const result = await requestApi('/api/me/push-subscriptions', {
        method: 'DELETE',
        body: JSON.stringify({ endpoint: subscription.endpoint }),
      });
      if (result.error) throw new Error(result.error.message);
      await subscription.unsubscribe();
    }
    setState('off');
  }

  async function change(on: boolean) {
    setBusy(true);
    setError(null);
    try {
      await (on ? turnOn() : turnOff());
    } catch (reason) {
      setError(reason instanceof Error && reason.message ? reason.message : 'That did not work. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  const detail: Record<State, string> = {
    loading: 'Checking this browser…',
    unsupported: 'This browser cannot show notifications from websites. On an iPhone, add Bank Seal to your Home Screen first.',
    blocked: 'Notifications are blocked for this site. Allow them in your browser’s site settings, then come back.',
    off: 'News and notices on this device, even when Bank Seal is not open. Applies to this browser only.',
    on: 'On for this browser. Turn it on separately on your other devices.',
  };

  return (
    <div className={className}>
      <FormAlert message={error} />
      <Card>
        <label className="flex cursor-pointer items-start justify-between gap-4 p-card">
          <span>
            <span className="block text-sm font-semibold text-ink-900">Browser notifications</span>
            <span className="mt-1 block text-sm text-ink-500" aria-live="polite">
              {detail[state]}
            </span>
          </span>
          <input
            type="checkbox"
            role="switch"
            checked={state === 'on'}
            disabled={busy || state === 'loading' || state === 'unsupported' || state === 'blocked'}
            onChange={(event) => change(event.target.checked)}
            className="mt-0.5 size-5 shrink-0 accent-brand-600"
          />
        </label>
      </Card>
    </div>
  );
}
