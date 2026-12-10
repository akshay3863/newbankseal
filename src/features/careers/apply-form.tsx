'use client';

import { AlertCircle, CheckCircle2, RotateCw } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { type FormEvent, type ReactNode, useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { FileField } from '@/components/ui/file-field';
import { Input, Textarea } from '@/components/ui/input';
import { APPLICATION_STATUS_LABEL, type FileLink } from '@/domain/job';
import { PDF_TYPE } from '@/lib/file-types';
import { track } from '@/lib/analytics';
import { text, useApiRequest } from '@/lib/use-api-request';
import { applySchema } from '@/lib/validation/content';

interface Profile {
  fullName: string;
  email: string;
  phone: string | null;
}

/** What was sent, kept to show back on the confirmation. */
interface Sent {
  fullName: string;
  phone: string;
  resume: string;
}

export function ApplyForm({ slug, jobTitle, profile }: { slug: string; jobTitle: string; profile: Profile }) {
  const { send, pending, error, code, fieldErrors } = useApiRequest();
  const [resume, setResume] = useState<FileLink | null>(null);
  const [sent, setSent] = useState<Sent | null>(null);
  const formRef = useRef<HTMLFormElement>(null);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const body = {
      fullName: text(form, 'fullName'),
      phone: text(form, 'phone'),
      message: text(form, 'message') ?? '',
      resumeId: resume?.id ?? '',
    };
    if (await send(`/api/jobs/${slug}/apply`, { body, schema: applySchema })) {
      track('job_apply');
      setSent({ fullName: body.fullName ?? profile.fullName, phone: body.phone ?? '', resume: resume?.name ?? 'CV' });
    }
  }

  if (sent) return <Confirmation jobTitle={jobTitle} email={profile.email} sent={sent} />;

  return (
    <form ref={formRef} method="post" onSubmit={onSubmit} noValidate className="space-y-5">
      <h2 className="text-h5 font-bold text-ink-900">Apply for this job</h2>

      {error ? (
        <Failure
          message={error}
          code={code}
          path={`/careers/${slug}`}
          pending={pending}
          // The fields keep what was typed and the CV stays attached, so a retry
          // resends exactly the same application.
          onRetry={() => formRef.current?.requestSubmit()}
        />
      ) : null}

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

/**
 * The failure banner, with the way out that fits the failure.
 *
 * A retry is offered only where one can succeed: the server or the connection failed,
 * or the request was turned away for now. Bad input is fixed in the highlighted
 * fields, an expired session by signing in, and a conflict — already applied, or the
 * job closed meanwhile — by reloading, which swaps this form for the page's own
 * account of where things stand.
 */
function Failure({
  message,
  code,
  path,
  pending,
  onRetry,
}: {
  message: string;
  code: ReturnType<typeof useApiRequest>['code'];
  path: string;
  pending: boolean;
  onRetry: () => void;
}) {
  const router = useRouter();
  const invalid = code === 'INVALID' || code === 'VALIDATION_FAILED';

  let action: ReactNode = null;
  if (code === 'UNAUTHENTICATED') {
    action = (
      <Button asChild size="sm" variant="outline">
        <Link href={`/sign-in?next=${encodeURIComponent(path)}`}>Sign in again</Link>
      </Button>
    );
  } else if (code === 'CONFLICT' || code === 'NOT_FOUND') {
    action = (
      <Button type="button" size="sm" variant="outline" onClick={() => router.refresh()}>
        See where it stands
      </Button>
    );
  } else if (!invalid && code !== 'FORBIDDEN') {
    action = (
      <Button type="button" size="sm" variant="outline" onClick={onRetry} disabled={pending}>
        <RotateCw aria-hidden="true" className={pending ? 'animate-spin' : undefined} />
        {pending ? 'Trying again…' : 'Try again'}
      </Button>
    );
  }

  return (
    <div role="alert" className="rounded-btn border border-danger-500/25 bg-danger-soft p-4">
      <div className="flex items-start gap-2.5">
        <AlertCircle className="mt-0.5 size-5 shrink-0 text-danger-500" aria-hidden="true" />
        <div className="min-w-0">
          <p className="text-sm font-semibold text-ink-900">
            {invalid ? 'Check the highlighted fields' : 'Your application was not sent'}
          </p>
          <p className="mt-1 text-sm text-ink-700">{message}</p>
          {action ? <div className="mt-3">{action}</div> : null}
        </div>
      </div>
    </div>
  );
}

/**
 * The confirmation that replaces the form: what was sent, where it stands, and what
 * happens next. Focus moves to its heading, so keyboard and screen-reader users land
 * on the result rather than on a button that no longer exists.
 */
function Confirmation({ jobTitle, email, sent }: { jobTitle: string; email: string; sent: Sent }) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => headingRef.current?.focus(), []);

  return (
    <div role="status">
      <div className="flex items-start gap-3">
        <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-full bg-success-soft">
          <CheckCircle2 className="size-6 text-success-500" aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <h2 ref={headingRef} tabIndex={-1} className="text-h5 font-bold text-ink-900 outline-none">
            Application sent
          </h2>
          <p className="mt-1 text-sm text-ink-600">
            Thank you. We have your application for <span className="font-medium text-ink-800">{jobTitle}</span>.
          </p>
        </div>
      </div>

      <dl className="mt-5 space-y-2 rounded-btn bg-ink-50 p-4 text-sm">
        <Row label="Name" value={sent.fullName} />
        <Row label="Mobile" value={sent.phone} />
        <Row label="CV" value={sent.resume} />
        <Row label="Status" value={APPLICATION_STATUS_LABEL.received} />
      </dl>

      <p className="mt-4 text-sm text-ink-600">
        Our hiring team reads every application and will reply to <span className="font-medium text-ink-800">{email}</span>.
        You can follow its status in your account.
      </p>

      <div className="mt-5 flex flex-col gap-2">
        <Button asChild className="w-full">
          <Link href="/account/applications">View my applications</Link>
        </Button>
        <Button asChild variant="outline" className="w-full">
          <Link href="/careers">See other jobs</Link>
        </Button>
      </div>
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-4">
      <dt className="shrink-0 text-ink-500">{label}</dt>
      <dd className="min-w-0 truncate text-right font-medium text-ink-800">{value}</dd>
    </div>
  );
}
