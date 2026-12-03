'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent, type ReactNode } from 'react';
import type { z } from 'zod';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Field } from '@/components/ui/field';
import { FileField } from '@/components/ui/file-field';
import { FormAlert } from '@/components/ui/form-alert';
import { FormSelect } from '@/components/ui/form-select';
import { Input, Textarea } from '@/components/ui/input';
import type { AdminArticle, AdminJob } from '@/domain/admin/content';
import { EMPLOYMENT_LABEL, WORKPLACE_LABEL, type FileLink } from '@/domain/job';
import { ARTICLE_SECTION, INDIAN_STATES } from '@/domain/listing';
import type { RichNode } from '@/domain/rich-text';
import { IMAGE_TYPES, PDF_TYPE } from '@/lib/file-types';
import { number, text, useApiRequest } from '@/lib/use-api-request';
import { toIstInputValue } from '@/lib/validation/admin-listing';
import { articleSchema, jobSchema } from '@/lib/validation/content';
import { RichTextEditor } from './rich-text-editor';

type Errors = (name: string) => string | undefined;
const options = (labels: Record<string, string>) => Object.entries(labels).map(([value, label]) => ({ value, label }));

/** Everything an article and a job share: the text, a PDF, search engine fields, and publishing. */
function ContentForm({
  current,
  api,
  adminPath,
  publicPath,
  schema,
  read,
  editorLabel,
  children,
}: {
  current?: AdminArticle | AdminJob;
  api: string;
  adminPath: string;
  publicPath: string;
  schema: z.ZodTypeAny;
  read: (form: FormData) => object;
  editorLabel: string;
  children: (errorFor: Errors) => ReactNode;
}) {
  const router = useRouter();
  const { send, pending, error, fieldErrors } = useApiRequest();
  const [content, setContent] = useState<RichNode | null>(current?.content ?? null);
  const [attachment, setAttachment] = useState<FileLink | null>(current?.attachment ?? null);
  const [saved, setSaved] = useState(false);
  const errorFor: Errors = (name) => fieldErrors[name]?.[0];
  const published = Boolean(current?.publishedAt);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaved(false);
    const button = (event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
    const form = new FormData(event.currentTarget);
    const body = {
      ...read(form),
      title: text(form, 'title'),
      slug: text(form, 'slug') ?? '',
      content: content ?? { type: 'doc', content: [] },
      attachmentId: attachment?.id ?? null,
      seoTitle: text(form, 'seoTitle') ?? '',
      seoDescription: text(form, 'seoDescription') ?? '',
      // Enter in a field saves without changing whether the page is public.
      publish: button?.value ? button.value === 'publish' : published,
    };
    const result = await send<{ id: string }>(current ? `${api}/${current.id}` : api, { method: current ? 'PATCH' : 'POST', body, schema });
    if (!result) return;
    if (current) {
      setSaved(true);
      router.refresh();
    } else {
      router.push(`${adminPath}/${result.data.id}`);
    }
  }

  async function remove() {
    if (!current || !window.confirm('Delete this? It cannot be undone.')) return;
    if (await send(`${api}/${current.id}`, { method: 'DELETE' })) router.push(adminPath);
  }

  return (
    <form method="post" onSubmit={onSubmit} noValidate className="grid items-start gap-gap xl:grid-cols-[minmax(0,1fr)_20rem]">
      <div className="min-w-0 space-y-gap">
        <FormAlert message={error} />
        <Card className="space-y-5 p-card">
          <Field label="Title" error={errorFor('title')} required>
            {(field) => <Input {...field} name="title" defaultValue={current?.title} maxLength={200} />}
          </Field>
          {children(errorFor)}
          <RichTextEditor label={editorLabel} initial={content} onChange={setContent} error={errorFor('content')} />
          <FileField
            label="PDF to download"
            hint="Optional. Up to 4 MB."
            accept={PDF_TYPE}
            uploadTo="/api/admin/files"
            value={attachment}
            onChange={setAttachment}
          />
        </Card>
      </div>

      <div className="space-y-gap xl:sticky xl:top-6">
        <Card className="space-y-3 p-card">
          <div className="flex items-center justify-between">
            <h2 className="text-h5 font-bold text-ink-900">Status</h2>
            <Badge tone={published ? 'success' : 'neutral'}>{published ? 'Published' : 'Draft'}</Badge>
          </div>
          <div className="flex flex-col gap-2">
            <Button type="submit" value="publish" disabled={pending}>
              {published ? 'Save changes' : 'Publish'}
            </Button>
            <Button type="submit" value="draft" variant="outline" disabled={pending}>
              {published ? 'Unpublish' : 'Save draft'}
            </Button>
            {published ? (
              <Button asChild variant="ghost">
                <Link href={`${publicPath}/${current?.slug}`}>View on site</Link>
              </Button>
            ) : null}
            {current ? (
              <Button variant="ghost" className="text-danger-500" disabled={pending} onClick={remove}>
                Delete
              </Button>
            ) : null}
          </div>
          <p role="status" className="text-sm text-success-500">
            {saved ? 'Saved' : ''}
          </p>
        </Card>

        <Card className="space-y-5 p-card">
          <h2 className="text-h5 font-bold text-ink-900">Search engines</h2>
          <Field label="Search title" hint="Up to 60 characters shows in full. Empty: the title." error={errorFor('seoTitle')}>
            {(field) => <Input {...field} name="seoTitle" defaultValue={current?.seoTitle ?? ''} maxLength={70} />}
          </Field>
          <Field label="Search description" hint="Up to 160 characters shows in full. Empty: the description above." error={errorFor('seoDescription')}>
            {(field) => <Textarea {...field} name="seoDescription" defaultValue={current?.seoDescription ?? ''} maxLength={170} rows={3} />}
          </Field>
          <Field
            label="Page address"
            hint={published ? 'Fixed while the page is published.' : 'Made from the title if empty.'}
            error={errorFor('slug')}
          >
            {(field) => <Input {...field} name="slug" defaultValue={current?.slug} readOnly={published} maxLength={200} />}
          </Field>
        </Card>
      </div>
    </form>
  );
}

const SECTIONS = Object.entries(ARTICLE_SECTION).map(([value, { label }]) => ({ value, label }));

export function ArticleForm({ article }: { article?: AdminArticle }) {
  const [cover, setCover] = useState<string | null>(article?.coverImageUrl ?? null);
  return (
    <ContentForm
      current={article}
      api="/api/admin/articles"
      adminPath="/admin/articles"
      publicPath={ARTICLE_SECTION[article?.kind ?? 'article'].path}
      schema={articleSchema}
      editorLabel="Article"
      read={(form) => ({ kind: text(form, 'kind') ?? article?.kind, excerpt: text(form, 'excerpt'), coverImageUrl: cover })}
    >
      {(errorFor) => (
        <>
          {/* Part of the page's address, so fixed while published. */}
          {article?.publishedAt ? null : (
            <Field label="Section" error={errorFor('kind')}>
              {(field) => <FormSelect {...field} name="kind" defaultValue={article?.kind ?? 'article'} options={SECTIONS} />}
            </Field>
          )}
          <Field label="Description" hint="One or two sentences, shown on cards and in search results." error={errorFor('excerpt')} required>
            {(field) => <Textarea {...field} name="excerpt" defaultValue={article?.excerpt ?? ''} maxLength={400} rows={3} />}
          </Field>
          <FileField
            label="Cover image"
            hint="JPEG, PNG or WebP, up to 4 MB."
            accept={IMAGE_TYPES.join(',')}
            uploadTo="/api/admin/files"
            value={null}
            onChange={(file) => setCover(file ? `/files/${file.id}` : null)}
          />
          {cover ? (
            <div className="relative aspect-2/1 max-w-sm overflow-hidden rounded-card bg-ink-100">
              <Image src={cover} alt="Cover" fill sizes="24rem" className="object-cover" />
              <Button size="sm" variant="outline" className="absolute right-2 bottom-2" onClick={() => setCover(null)}>
                Remove
              </Button>
            </div>
          ) : null}
        </>
      )}
    </ContentForm>
  );
}

export function JobForm({ job }: { job?: AdminJob }) {
  return (
    <ContentForm
      current={job}
      api="/api/admin/jobs"
      adminPath="/admin/jobs"
      publicPath="/careers"
      schema={jobSchema}
      editorLabel="About the job"
      read={(form) => ({
        summary: text(form, 'summary'),
        city: text(form, 'city'),
        state: text(form, 'state'),
        employmentType: text(form, 'employmentType'),
        workplace: text(form, 'workplace'),
        salaryMinInr: number(form, 'salaryMinInr'),
        salaryMaxInr: number(form, 'salaryMaxInr'),
        closesOn: text(form, 'closesOn') || null,
      })}
    >
      {(errorFor) => {
        const pay = { type: 'number', min: 0, step: 1, inputMode: 'numeric' } as const;
        return (
          <>
            <Field label="Description" hint="One or two sentences, shown in the list and in search results." error={errorFor('summary')} required>
              {(field) => <Textarea {...field} name="summary" defaultValue={job?.summary} maxLength={300} rows={3} />}
            </Field>
            <div className="grid gap-5 sm:grid-cols-2">
              <Field label="City" error={errorFor('city')} required>
                {(field) => <Input {...field} name="city" defaultValue={job?.city} maxLength={120} />}
              </Field>
              <Field label="State" error={errorFor('state')} required>
                {(field) => (
                  <FormSelect {...field} name="state" defaultValue={job?.state} options={INDIAN_STATES.map((state) => ({ value: state, label: state }))} />
                )}
              </Field>
              <Field label="Type" error={errorFor('employmentType')}>
                {(field) => <FormSelect {...field} name="employmentType" defaultValue={job?.employmentType ?? 'full_time'} options={options(EMPLOYMENT_LABEL)} />}
              </Field>
              <Field label="Where" error={errorFor('workplace')}>
                {(field) => <FormSelect {...field} name="workplace" defaultValue={job?.workplace ?? 'onsite'} options={options(WORKPLACE_LABEL)} />}
              </Field>
              <Field label="Lowest yearly pay (₹)" error={errorFor('salaryMinInr')}>
                {(field) => <Input {...field} {...pay} name="salaryMinInr" defaultValue={job?.salaryMinInr ?? ''} />}
              </Field>
              <Field label="Highest yearly pay (₹)" error={errorFor('salaryMaxInr')}>
                {(field) => <Input {...field} {...pay} name="salaryMaxInr" defaultValue={job?.salaryMaxInr ?? ''} />}
              </Field>
              <Field label="Last day to apply" hint="Empty: open until you unpublish it." error={errorFor('closesOn')}>
                {(field) => <Input {...field} name="closesOn" type="date" defaultValue={toIstInputValue(job?.closesAt ?? null).slice(0, 10)} />}
              </Field>
            </div>
          </>
        );
      }}
    </ContentForm>
  );
}
