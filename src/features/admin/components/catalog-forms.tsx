'use client';

import { useRouter } from 'next/navigation';
import { useState, type FormEvent, type ReactNode } from 'react';
import type { z } from 'zod';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { FormAlert } from '@/components/ui/form-alert';
import { FormCheckbox } from '@/components/ui/form-checkbox';
import { FormSelect } from '@/components/ui/form-select';
import { Input } from '@/components/ui/input';
import type { AdminBank, AdminCity } from '@/domain/admin/catalog';
import { INDIAN_STATES } from '@/domain/listing';
import { number, text, useApiRequest } from '@/lib/use-api-request';
import { createBankSchema, createCitySchema, updateBankSchema, updateCitySchema } from '@/lib/validation/admin-catalog';

/** Create or edit one row of reference data, opened from a native disclosure. */
function CatalogForm({
  label,
  name,
  path,
  id,
  schema,
  read,
  children,
}: {
  label: string;
  /** What is being edited, for screen readers: the visible label repeats down a table. */
  name?: string;
  path: string;
  id?: string;
  schema: z.ZodTypeAny;
  read: (form: FormData) => unknown;
  children: (errorFor: (name: string) => string | undefined) => ReactNode;
}) {
  const router = useRouter();
  const { send, pending, error, fieldErrors } = useApiRequest();
  const [open, setOpen] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const result = await send(id ? `${path}/${id}` : path, { method: id ? 'PATCH' : 'POST', body: read(new FormData(form)), schema });
    if (!result) return;
    if (!id) form.reset();
    setOpen(false);
    router.refresh();
  }

  return (
    <details open={open} onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary className="inline-flex h-control-sm cursor-pointer items-center rounded-btn px-3 text-sm font-medium text-brand-600 hover:bg-brand-50">
        {label}
        {name ? <span className="sr-only"> {name}</span> : null}
      </summary>
      <form method="post" onSubmit={onSubmit} noValidate className="mt-3 w-full min-w-64 max-w-xl space-y-4 rounded-card bg-ink-50 p-card">
        <FormAlert message={error} />
        {children((name) => fieldErrors[name]?.[0])}
        <Button type="submit" size="sm" disabled={pending}>
          {pending ? 'Saving…' : 'Save'}
        </Button>
      </form>
    </details>
  );
}

const SLUG_HINT = 'Made from the name if left empty. It cannot be changed later.';

export function BankForm({ bank }: { bank?: AdminBank }) {
  return (
    <CatalogForm
      label={bank ? 'Edit' : 'Add a bank'}
      name={bank?.name}
      path="/api/admin/banks"
      id={bank?.id}
      schema={bank ? updateBankSchema : createBankSchema}
      read={(form) => ({
        name: text(form, 'name'),
        ...(bank ? {} : { slug: text(form, 'slug') || undefined }),
        shortName: text(form, 'shortName'),
        logoUrl: text(form, 'logoUrl') || null,
        contactName: text(form, 'contactName'),
        contactPhone: text(form, 'contactPhone'),
        contactEmail: text(form, 'contactEmail'),
        displayOrder: number(form, 'displayOrder') ?? 0,
      })}
    >
      {(errorFor) => {
        const input = (name: keyof AdminBank, label: string, props: React.ComponentProps<typeof Input> = {}, hint?: string) => (
          <Field label={label} hint={hint} error={errorFor(name)} required={props.required}>
            {(field) => <Input {...field} name={name} defaultValue={bank?.[name] ?? ''} {...props} />}
          </Field>
        );
        return (
          <>
            {input('name', 'Name', { required: true, maxLength: 160 })}
            {bank ? null : input('slug', 'Page address', { maxLength: 80 }, SLUG_HINT)}
            {input('shortName', 'Short name', { maxLength: 40 })}
            {input('logoUrl', 'Logo link', { type: 'url', placeholder: 'https://' })}
            {input('contactName', 'Auction desk contact', { maxLength: 120 }, 'Shown to entitled viewers only.')}
            {input('contactPhone', 'Contact phone', { type: 'tel' })}
            {input('contactEmail', 'Contact email', { type: 'email' })}
            {input('displayOrder', 'Order in lists', { type: 'number', min: 0, defaultValue: bank?.displayOrder ?? 0 })}
          </>
        );
      }}
    </CatalogForm>
  );
}

export function CityForm({ city }: { city?: AdminCity }) {
  return (
    <CatalogForm
      label={city ? 'Edit' : 'Add a city'}
      name={city?.name}
      path="/api/admin/locations"
      id={city?.id}
      schema={city ? updateCitySchema : createCitySchema}
      read={(form) => ({
        name: text(form, 'name'),
        state: text(form, 'state'),
        isPopular: form.get('isPopular') === 'on',
        ...(city ? {} : { slug: text(form, 'slug') || undefined }),
      })}
    >
      {(errorFor) => (
        <>
          <Field label="Name" error={errorFor('name')} required>
            {(field) => <Input {...field} name="name" defaultValue={city?.name} maxLength={120} />}
          </Field>
          <Field label="State" error={errorFor('state')} required>
            {(field) => (
              <FormSelect {...field} name="state" defaultValue={city?.state} options={INDIAN_STATES.map((state) => ({ value: state, label: state }))} />
            )}
          </Field>
          {city ? null : (
            <Field label="Page address" hint={SLUG_HINT} error={errorFor('slug')}>
              {(field) => <Input {...field} name="slug" maxLength={80} />}
            </Field>
          )}
          <FormCheckbox name="isPopular" label="Show among popular cities" defaultChecked={city?.isPopular} />
        </>
      )}
    </CatalogForm>
  );
}
