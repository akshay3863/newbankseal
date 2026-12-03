'use client';

import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Field } from '@/components/ui/field';
import { FormAlert } from '@/components/ui/form-alert';
import { Input } from '@/components/ui/input';
import type { AccountProfile, AccountSession } from '@/domain/account';
import { PasswordInput } from '@/features/auth/components/password-input';
import { formatDateTime } from '@/lib/format';
import { text, useApiRequest } from '@/lib/use-api-request';
import { changePasswordSchema, updateProfileSchema } from '@/lib/validation/auth';

const Saved = ({ show, children }: { show: boolean; children: string }) => (
  <p role="status" className="text-sm text-success-500">
    {show ? children : ''}
  </p>
);

export function ProfileForm({ profile }: { profile: AccountProfile }) {
  const router = useRouter();
  const { send, pending, error, fieldErrors } = useApiRequest();
  const [saved, setSaved] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setSaved(false);
    const body = { fullName: text(form, 'fullName'), phone: text(form, 'phone') };
    if (!(await send('/api/me/profile', { method: 'PATCH', body, schema: updateProfileSchema }))) return;
    setSaved(true);
    router.refresh();
  }

  return (
    <Card className="p-card">
      <h2 className="mb-4 text-h5 font-bold text-ink-900">Your details</h2>
      <form method="post" onSubmit={onSubmit} noValidate className="max-w-md space-y-5">
        <FormAlert message={error} />
        <Field label="Full name" error={fieldErrors.fullName?.[0]} required>
          {(field) => <Input {...field} name="fullName" autoComplete="name" defaultValue={profile.fullName} maxLength={120} />}
        </Field>
        <Field label="Email address" hint="You sign in with this address. It cannot be changed here.">
          {(field) => <Input {...field} type="email" value={profile.email} readOnly />}
        </Field>
        <Field label="Mobile number" error={fieldErrors.phone?.[0]}>
          {(field) => <Input {...field} name="phone" type="tel" autoComplete="tel" defaultValue={profile.phone ?? ''} />}
        </Field>
        <div className="flex items-center gap-4">
          <Button type="submit" disabled={pending}>
            Save details
          </Button>
          <Saved show={saved}>Saved</Saved>
        </div>
      </form>
    </Card>
  );
}

export function PasswordForm() {
  const router = useRouter();
  const { send, pending, error, fieldErrors } = useApiRequest();
  const [saved, setSaved] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const element = event.currentTarget;
    const form = new FormData(element);
    setSaved(false);
    // Passwords are sent exactly as typed, never trimmed.
    const body = { currentPassword: form.get('currentPassword'), newPassword: form.get('newPassword') };
    if (!(await send('/api/auth/change-password', { body, schema: changePasswordSchema }))) return;
    element.reset();
    setSaved(true);
    router.refresh();
  }

  return (
    <Card className="p-card">
      <h2 className="mb-1 text-h5 font-bold text-ink-900">Change password</h2>
      <p className="mb-4 text-sm text-ink-500">This signs you out on every other device.</p>
      <form method="post" onSubmit={onSubmit} noValidate className="max-w-md space-y-5">
        <FormAlert message={error} />
        <Field label="Current password" error={fieldErrors.currentPassword?.[0]} required>
          {(field) => <PasswordInput {...field} name="currentPassword" autoComplete="current-password" />}
        </Field>
        <Field label="New password" hint="At least 12 characters." error={fieldErrors.newPassword?.[0]} required>
          {(field) => <PasswordInput {...field} name="newPassword" autoComplete="new-password" />}
        </Field>
        <div className="flex items-center gap-4">
          <Button type="submit" disabled={pending}>
            Change password
          </Button>
          <Saved show={saved}>Password changed</Saved>
        </div>
      </form>
    </Card>
  );
}

/** `Chrome on macOS`, from the user agent: enough to recognise a device, not to identify one. */
function deviceName(userAgent: string | null): string {
  if (!userAgent) return 'Unknown device';
  const find = (names: Array<[RegExp, string]>) => names.find(([pattern]) => pattern.test(userAgent))?.[1];
  const browser = find([[/Edg\//, 'Edge'], [/Firefox\//, 'Firefox'], [/Chrome\//, 'Chrome'], [/Safari\//, 'Safari']]);
  const system = find([[/iPhone|iPad/, 'iOS'], [/Android/, 'Android'], [/Mac OS X/, 'macOS'], [/Windows/, 'Windows'], [/Linux/, 'Linux']]);
  return [browser ?? 'Browser', system && `on ${system}`].filter(Boolean).join(' ');
}

export function SessionList({ sessions }: { sessions: AccountSession[] }) {
  const router = useRouter();
  const { send, pending, error } = useApiRequest();

  async function revoke(path: string) {
    if (await send(path, { method: 'DELETE' })) router.refresh();
  }

  return (
    <Card className="p-card">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-h5 font-bold text-ink-900">Where you are signed in</h2>
        {sessions.length > 1 ? (
          <Button variant="outline" size="sm" disabled={pending} onClick={() => revoke('/api/auth/sessions')}>
            Sign out other devices
          </Button>
        ) : null}
      </div>
      <FormAlert message={error} />
      <ul className="divide-y divide-border-subtle">
        {sessions.map((session) => (
          <li key={session.id} className="flex items-center justify-between gap-3 py-3 text-sm">
            <div>
              <p className="flex items-center gap-2 font-medium text-ink-900">
                {deviceName(session.userAgent)}
                {session.current ? <Badge tone="success">This device</Badge> : null}
              </p>
              <p className="text-xs text-ink-500">
                Last used {formatDateTime(session.lastUsedAt)}
                {session.ipAddress ? ` · ${session.ipAddress}` : ''}
              </p>
            </div>
            {session.current ? null : (
              <Button variant="ghost" size="sm" disabled={pending} onClick={() => revoke(`/api/auth/sessions/${session.id}`)}>
                Sign out
              </Button>
            )}
          </li>
        ))}
      </ul>
    </Card>
  );
}
