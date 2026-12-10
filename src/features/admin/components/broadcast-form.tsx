'use client';

import { Plus, Trash2 } from 'lucide-react';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Field } from '@/components/ui/field';
import { FileField } from '@/components/ui/file-field';
import { FormAlert } from '@/components/ui/form-alert';
import { Input, Textarea } from '@/components/ui/input';
import { BROADCAST_KIND, type BroadcastAudience, type BroadcastKind } from '@/domain/admin/notification';
import { MAX_BROADCAST_LINKS, type BroadcastLink } from '@/domain/broadcast';
import { IMAGE_TYPES } from '@/lib/file-types';
import { formatCount } from '@/lib/format';
import { useApiRequest } from '@/lib/use-api-request';
import { broadcastSchema, type BroadcastInput } from '@/lib/validation/admin-notification';

const ICON = '/brand/notification-icon.png';
const plural = (count: number, one: string, many = `${one}s`) => `${formatCount(count)} ${count === 1 ? one : many}`;

/**
 * Write a broadcast, see it as an email and as a browser notification, send it to yourself,
 * then to everyone it is for. The email preview is rendered by the server, with the code
 * that sends it, so what is shown is what arrives.
 */
export function BroadcastForm({ audience }: { audience: BroadcastAudience & { pushConfigured: boolean } }) {
  const router = useRouter();
  const sending = useApiRequest();
  const previewing = useApiRequest();

  const [kind, setKind] = useState<BroadcastKind>('announcement');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [image, setImage] = useState<string | null>(null);
  const [links, setLinks] = useState<BroadcastLink[]>([]);
  const [email, setEmail] = useState(true);
  const [push, setPush] = useState(audience.pushConfigured);
  const [notice, setNotice] = useState<string | null>(null);
  const [preview, setPreview] = useState<{ subject: string; html: string } | null>(null);

  const draft: BroadcastInput = useMemo(
    () => ({ kind, title, body, imageUrl: image, links, email, push }),
    [kind, title, body, image, links, email, push],
  );
  const errorFor = (name: string) => sending.fieldErrors[name]?.[0];

  // Re-render the email a moment after typing stops. A draft that is not valid yet keeps
  // the last good preview rather than flashing an empty one.
  useEffect(() => {
    const previewDraft = { ...draft, title: draft.title || 'Your title', body: draft.body || 'Your message.', email: true };
    if (!broadcastSchema.safeParse(previewDraft).success) return;
    const timer = window.setTimeout(async () => {
      const result = await previewing.send<{ subject: string; html: string }>('/api/admin/notifications/broadcasts/preview', {
        body: previewDraft,
      });
      if (result) setPreview(result.data);
    }, 400);
    return () => window.clearTimeout(timer);
    // `previewing.send` changes identity every render; the draft is what matters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft]);

  const emails = kind === 'announcement' ? audience.announcementEmails : audience.serviceEmails;
  const reach = [
    ...(email ? [plural(emails, 'email')] : []),
    ...(push ? [`notifications to ${plural(audience.pushPeople, 'person', 'people')}’s browsers`] : []),
  ].join(' and ');

  function updateLink(index: number, change: Partial<BroadcastLink>) {
    setLinks((current) => current.map((link, i) => (i === index ? { ...link, ...change } : link)));
  }

  async function sendTest() {
    setNotice(null);
    const result = await sending.send<{ email: 'sent' | 'blocked' | 'off'; browsers: number }>(
      '/api/admin/notifications/broadcasts/test',
      { body: draft, schema: broadcastSchema },
    );
    if (!result) return;
    const { email: mail, browsers } = result.data;
    setNotice(
      [
        mail === 'sent' ? 'Test email sent to you.' : mail === 'blocked' ? 'Your address is blocked after a bounce, so no test email.' : '',
        push
          ? browsers > 0
            ? `Notification sent to ${plural(browsers, 'browser')} of yours.`
            : 'No browser of yours has notifications on: turn them on below to see one.'
          : '',
      ]
        .filter(Boolean)
        .join(' '),
    );
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setNotice(null);
    if (!broadcastSchema.safeParse(draft).success) {
      // Shows the field errors without asking anything first.
      await sending.send('/api/admin/notifications/broadcasts', { body: draft, schema: broadcastSchema });
      return;
    }
    if (!window.confirm(`Send “${title}” now? That is ${reach}. It cannot be taken back.`)) return;
    const result = await sending.send<{ id: string }>('/api/admin/notifications/broadcasts', { body: draft, schema: broadcastSchema });
    if (!result) return;
    setNotice(`Sending “${title}”. Progress is under Sent below.`);
    setTitle('');
    setBody('');
    setImage(null);
    setLinks([]);
    router.refresh();
  }

  return (
    <form method="post" onSubmit={onSubmit} noValidate className="grid items-start gap-gap xl:grid-cols-[minmax(0,1fr)_minmax(0,34rem)]">
      <div className="min-w-0 space-y-gap">
        <FormAlert message={sending.error} />
        {notice ? (
          <p role="status" className="rounded-btn border border-success-500/25 bg-success-soft px-3.5 py-3 text-sm text-ink-800">
            {notice}
          </p>
        ) : null}

        <Card className="space-y-5 p-card">
          <fieldset>
            <legend className="mb-2 text-meta font-medium text-ink-800 sm:text-sm">Kind</legend>
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-1 2xl:grid-cols-2">
              {(Object.keys(BROADCAST_KIND) as BroadcastKind[]).map((value) => (
                <label
                  key={value}
                  className="flex cursor-pointer gap-3 rounded-card border border-border-strong p-4 has-[:checked]:border-brand-500 has-[:checked]:bg-brand-50"
                >
                  <input
                    type="radio"
                    name="kind"
                    value={value}
                    checked={kind === value}
                    onChange={() => setKind(value)}
                    className="mt-1 size-4 shrink-0 accent-brand-600"
                  />
                  <span>
                    <span className="block text-sm font-semibold text-ink-900">{BROADCAST_KIND[value].label}</span>
                    <span className="mt-1 block text-xs leading-relaxed text-ink-500">{BROADCAST_KIND[value].hint}</span>
                  </span>
                </label>
              ))}
            </div>
          </fieldset>

          <Field label="Title" hint="The email's subject and the notification's heading." error={errorFor('title')} required>
            {(field) => <Input {...field} name="title" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} />}
          </Field>

          <Field
            label="Description"
            hint={`${body.length}/1000. A blank line starts a new paragraph. Notifications show the first 240 characters.`}
            error={errorFor('body')}
            required
          >
            {(field) => <Textarea {...field} name="body" value={body} onChange={(e) => setBody(e.target.value)} maxLength={1000} rows={6} />}
          </Field>

          <div className="space-y-3">
            <FileField
              label="Image"
              hint="Optional. JPEG, PNG or WebP up to 4 MB, about 1200 × 600. Without one, the email shows only the Bank Seal logo."
              accept={IMAGE_TYPES.join(',')}
              uploadTo="/api/admin/files"
              value={null}
              onChange={(file) => setImage(file ? `/files/${file.id}` : null)}
              error={errorFor('imageUrl')}
            />
            {image ? (
              <div className="relative aspect-2/1 max-w-sm overflow-hidden rounded-card bg-ink-100">
                <Image src={image} alt="Chosen image" fill sizes="24rem" className="object-cover" />
                <Button size="sm" variant="outline" className="absolute right-2 bottom-2" onClick={() => setImage(null)}>
                  Remove
                </Button>
              </div>
            ) : null}
          </div>

          <fieldset className="space-y-3">
            <legend className="mb-1 text-meta font-medium text-ink-800 sm:text-sm">Links</legend>
            <p className="text-xs text-ink-500">
              Up to {MAX_BROADCAST_LINKS}. The first is the button, and where a notification opens. An address starting with / is a page
              on this site.
            </p>
            {links.map((link, index) => (
              <div key={index} className="grid gap-2 sm:grid-cols-[12rem_minmax(0,1fr)_auto]">
                <Input
                  aria-label={`Link ${index + 1} text`}
                  placeholder={index === 0 ? 'See the auctions' : 'Read more'}
                  value={link.label}
                  maxLength={40}
                  onChange={(e) => updateLink(index, { label: e.target.value })}
                />
                <Input
                  aria-label={`Link ${index + 1} address`}
                  placeholder="https://… or /explore"
                  inputMode="url"
                  value={link.url}
                  maxLength={500}
                  onChange={(e) => updateLink(index, { url: e.target.value })}
                />
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={`Remove link ${index + 1}`}
                  onClick={() => setLinks((current) => current.filter((_, i) => i !== index))}
                >
                  <Trash2 aria-hidden="true" />
                </Button>
              </div>
            ))}
            {errorFor('links') ? (
              <p role="alert" className="text-xs font-medium text-danger-500">
                {errorFor('links')}
              </p>
            ) : null}
            {links.length < MAX_BROADCAST_LINKS ? (
              <Button size="sm" variant="outline" onClick={() => setLinks((current) => [...current, { label: '', url: '' }])}>
                <Plus aria-hidden="true" />
                Add a link
              </Button>
            ) : null}
          </fieldset>

          <fieldset className="space-y-2">
            <legend className="mb-1 text-meta font-medium text-ink-800 sm:text-sm">Send as</legend>
            <label className="flex cursor-pointer items-start gap-2.5">
              <input type="checkbox" checked={email} onChange={(e) => setEmail(e.target.checked)} className="mt-0.5 size-4 accent-brand-600" />
              <span className="text-sm text-ink-700">
                Email <span className="text-ink-500">· {plural(emails, 'person', 'people')}</span>
              </span>
            </label>
            <label className="flex cursor-pointer items-start gap-2.5">
              <input
                type="checkbox"
                checked={push}
                disabled={!audience.pushConfigured}
                onChange={(e) => setPush(e.target.checked)}
                className="mt-0.5 size-4 accent-brand-600"
              />
              <span className="text-sm text-ink-700">
                Browser notification{' '}
                <span className="text-ink-500">
                  ·{' '}
                  {audience.pushConfigured
                    ? `${plural(audience.pushPeople, 'person', 'people')} with notifications on`
                    : 'not set up on this server (VAPID keys)'}
                </span>
              </span>
            </label>
            {errorFor('email') || errorFor('push') ? (
              <p role="alert" className="text-xs font-medium text-danger-500">
                {errorFor('email') ?? errorFor('push')}
              </p>
            ) : null}
          </fieldset>

          <div className="flex flex-wrap gap-3 border-t border-border-subtle pt-5">
            <Button type="submit" disabled={sending.pending}>
              Send to everyone
            </Button>
            <Button variant="outline" disabled={sending.pending} onClick={sendTest}>
              Send a test to me
            </Button>
          </div>
        </Card>
      </div>

      <div className="min-w-0 space-y-gap xl:sticky xl:top-6">
        <section aria-labelledby="email-preview">
          <h2 id="email-preview" className="mb-2 text-sm font-semibold text-ink-900">
            Email preview
          </h2>
          <Card className="overflow-hidden">
            <div className="border-b border-border-subtle px-4 py-2.5 text-meta text-ink-500">
              <span className="font-medium text-ink-800">Subject:</span> {preview?.subject ?? (title || 'Your title')}
            </div>
            {preview ? (
              // No scripts, no forms, no navigation: only the email's own markup is shown.
              <iframe title="Email preview" sandbox="" srcDoc={preview.html} className="block h-[38rem] w-full bg-ink-100" />
            ) : (
              <p className="p-card text-sm text-ink-500">The email appears here as you write.</p>
            )}
          </Card>
        </section>

        <section aria-labelledby="push-preview">
          <h2 id="push-preview" className="mb-2 text-sm font-semibold text-ink-900">
            Browser notification preview
          </h2>
          <Card className="max-w-sm p-4 shadow-card">
            <div className="flex gap-3">
              <Image src={ICON} alt="" width={40} height={40} className="size-10 shrink-0 rounded-btn" />
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-ink-900">{title || 'Your title'}</p>
                <p className="line-clamp-3 text-meta text-ink-600">{body.replace(/\s+/g, ' ').trim() || 'Your message.'}</p>
                <p className="mt-1 text-xs text-ink-400">Bank Seal · {links[0]?.url ? 'opens your first link' : 'opens the home page'}</p>
              </div>
            </div>
            {image ? (
              <div className="relative mt-3 aspect-2/1 overflow-hidden rounded-btn bg-ink-100">
                <Image src={image} alt="" fill sizes="24rem" className="object-cover" />
              </div>
            ) : null}
          </Card>
          <p className="mt-2 text-xs text-ink-500">Each browser and phone draws its own; this is close to Chrome on a desktop.</p>
        </section>
      </div>
    </form>
  );
}

/** For broadcasts one run could not finish: out of time, or at the day's email limit. */
export function ContinueSendingButton() {
  const router = useRouter();
  const { send, pending, error } = useApiRequest();
  const [started, setStarted] = useState(false);

  async function resume() {
    if (await send('/api/admin/notifications/broadcasts/resume')) {
      setStarted(true);
      router.refresh();
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-3">
      <Button size="sm" variant="outline" disabled={pending} onClick={resume}>
        Continue sending
      </Button>
      <span role="status" className="text-meta text-ink-500">
        {error ?? (started ? 'Sending again. Refresh in a minute to see progress.' : '')}
      </span>
    </div>
  );
}
