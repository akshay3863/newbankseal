'use client';

import { useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { FormAlert } from '@/components/ui/form-alert';
import { Input, Textarea } from '@/components/ui/input';
import { track } from '@/lib/analytics';
import { text, useApiRequest } from '@/lib/use-api-request';
import { contactSchema } from '@/lib/validation/content';

export function ContactForm({ profile }: { profile: { fullName: string; email: string; phone: string | null } | null }) {
  const { send, pending, error, fieldErrors } = useApiRequest();
  const [done, setDone] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const body = { fullName: text(form, 'fullName'), email: text(form, 'email'), phone: text(form, 'phone') ?? '', message: text(form, 'message') };
    if (await send('/api/contact', { body, schema: contactSchema })) {
      track('contact_submit');
      setDone(true);
    }
  }

  if (done) {
    return (
      <div role="status">
        <h2 className="text-h5 font-bold text-ink-900">Message sent</h2>
        <p className="mt-2 text-sm text-ink-600">We’ll reply by email.</p>
      </div>
    );
  }

  return (
    <form method="post" onSubmit={onSubmit} noValidate className="space-y-5">
      <FormAlert message={error} />
      <Field label="Full name" error={fieldErrors.fullName?.[0]} required>
        {(field) => <Input {...field} name="fullName" autoComplete="name" defaultValue={profile?.fullName} maxLength={120} />}
      </Field>
      <Field label="Email address" error={fieldErrors.email?.[0]} required>
        {(field) => <Input {...field} name="email" type="email" autoComplete="email" defaultValue={profile?.email} />}
      </Field>
      <Field label="Mobile number" hint="Optional." error={fieldErrors.phone?.[0]}>
        {(field) => <Input {...field} name="phone" type="tel" autoComplete="tel" defaultValue={profile?.phone ?? ''} />}
      </Field>
      <Field label="Message" error={fieldErrors.message?.[0]} required>
        {(field) => <Textarea {...field} name="message" maxLength={3000} rows={6} />}
      </Field>
      <Button type="submit" size="lg" className="w-full" disabled={pending}>
        {pending ? 'Sending…' : 'Send message'}
      </Button>
    </form>
  );
}
