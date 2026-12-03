'use client';

import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { FileField } from '@/components/ui/file-field';
import { FormAlert } from '@/components/ui/form-alert';
import { Input, Textarea } from '@/components/ui/input';
import type { FileLink } from '@/domain/job';
import { PDF_TYPE } from '@/lib/file-types';
import { text, useApiRequest } from '@/lib/use-api-request';
import { applySchema } from '@/lib/validation/content';

export function ApplyForm({ slug, profile }: { slug: string; profile: { fullName: string; email: string; phone: string | null } }) {
  const { send, pending, error, fieldErrors } = useApiRequest();
  const [resume, setResume] = useState<FileLink | null>(null);
  const [done, setDone] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const body = { fullName: text(form, 'fullName'), phone: text(form, 'phone'), message: text(form, 'message') ?? '', resumeId: resume?.id ?? '' };
    if (await send(`/api/jobs/${slug}/apply`, { body, schema: applySchema })) setDone(true);
  }

  if (done) {
    return (
      <div role="status">
        <h2 className="text-h5 font-bold text-ink-900">Application sent</h2>
        <p className="mt-2 text-sm text-ink-600">
          Follow it in{' '}
          <Link href="/account/applications" className="font-medium text-brand-600 hover:underline">
            your account
          </Link>
          .
        </p>
      </div>
    );
  }

  return (
    <form method="post" onSubmit={onSubmit} noValidate className="space-y-5">
      <h2 className="text-h5 font-bold text-ink-900">Apply for this job</h2>
      <FormAlert message={error} />
      <Field label="Full name" error={fieldErrors.fullName?.[0]} required>
        {(field) => <Input {...field} name="fullName" autoComplete="name" defaultValue={profile.fullName} maxLength={120} />}
      </Field>
      <Field label="Email address" hint="We reply to your account's address.">
        {(field) => <Input {...field} type="email" value={profile.email} readOnly />}
      </Field>
      <Field label="Mobile number" error={fieldErrors.phone?.[0]} required>
        {(field) => <Input {...field} name="phone" type="tel" autoComplete="tel" defaultValue={profile.phone ?? ''} />}
      </Field>
      <FileField
        label="Your CV"
        hint="PDF, up to 4 MB. Only our hiring team can open it."
        accept={PDF_TYPE}
        uploadTo="/api/me/resume"
        value={resume}
        onChange={setResume}
        error={fieldErrors.resumeId?.[0]}
        required
      />
      <Field label="Why this job?" error={fieldErrors.message?.[0]}>
        {(field) => <Textarea {...field} name="message" maxLength={3000} rows={5} />}
      </Field>
      <Button type="submit" size="lg" className="w-full" disabled={pending}>
        {pending ? 'Sending…' : 'Send application'}
      </Button>
    </form>
  );
}
