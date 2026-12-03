'use client';

import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Field } from '@/components/ui/field';
import { FormAlert } from '@/components/ui/form-alert';
import { FormCheckbox } from '@/components/ui/form-checkbox';
import { FormSelect, NO_CHOICE } from '@/components/ui/form-select';
import { Input, Textarea } from '@/components/ui/input';
import type { ListingFormOptions } from '@/domain/admin/catalog';
import type { AdminListingDetail } from '@/domain/admin/listing';
import { AREA_UNIT_LABEL, ASSET_TYPE_LABEL, POSSESSION_LABEL, SALE_TYPE_LABEL } from '@/domain/listing';
import { number, text, useApiRequest } from '@/lib/use-api-request';
import { createAdminListingSchema, updateAdminListingSchema } from '@/lib/validation/admin-listing';

const toOptions = (labels: Record<string, string>) => Object.entries(labels).map(([value, label]) => ({ value, label }));
const choice = (form: FormData, name: string) => {
  const value = text(form, name);
  return !value || value === NO_CHOICE ? null : value;
};

/** Create a draft, or edit a listing's own details. Auctions, images and status are separate. */
export function ListingForm({ listing, options }: { listing?: AdminListingDetail; options: ListingFormOptions }) {
  const router = useRouter();
  const { send, pending, error, fieldErrors } = useApiRequest();
  const [saved, setSaved] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaved(false);
    const form = new FormData(event.currentTarget);
    const areaValue = number(form, 'areaValue');
    const body = {
      title: text(form, 'title'),
      description: text(form, 'description'),
      assetType: choice(form, 'assetType') ?? undefined,
      saleType: choice(form, 'saleType') ?? undefined,
      possessionType: choice(form, 'possessionType') ?? undefined,
      categoryId: choice(form, 'categoryId'),
      bankId: choice(form, 'bankId') ?? '',
      cityId: choice(form, 'cityId') ?? '',
      addressLine: text(form, 'addressLine'),
      locality: text(form, 'locality'),
      pincode: text(form, 'pincode'),
      areaValue,
      // The unit is always preselected, so on its own it means nothing.
      areaUnit: areaValue === null ? null : choice(form, 'areaUnit'),
      buildingName: text(form, 'buildingName'),
      borrowerName: text(form, 'borrowerName'),
      isFeatured: form.get('isFeatured') === 'on',
    };

    if (listing) {
      const slug = text(form, 'slug');
      const result = await send(`/api/admin/listings/${listing.id}`, {
        method: 'PATCH',
        body: { ...body, ...(slug && slug !== listing.slug ? { slug } : {}), expectedUpdatedAt: listing.updatedAt },
        schema: updateAdminListingSchema,
      });
      if (!result) return;
      setSaved(true);
      router.refresh();
    } else {
      const result = await send<AdminListingDetail>('/api/admin/listings', { body, schema: createAdminListingSchema });
      if (result) router.push(`/admin/listings/${result.data.id}/edit`);
    }
  }

  const errorFor = (name: string) => fieldErrors[name]?.[0];
  const input = (name: string, label: string, props: React.ComponentProps<typeof Input> = {}, hint?: string) => (
    <Field label={label} hint={hint} error={errorFor(name)} required={props.required}>
      {(field) => <Input {...field} name={name} {...props} />}
    </Field>
  );

  return (
    // Keyed on the saved version, so a refresh after saving shows what was stored.
    <form key={listing?.updatedAt} method="post" onSubmit={onSubmit} noValidate>
      <FormAlert message={error} />
      <Card className="space-y-5 p-card">
        {input('title', 'Title', { defaultValue: listing?.title, maxLength: 200, required: true })}
        <Field label="Description" hint="Required before publishing." error={errorFor('description')}>
          {(field) => <Textarea {...field} name="description" defaultValue={listing?.description ?? ''} rows={6} />}
        </Field>

        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="Bank" error={errorFor('bankId')} required>
            {(field) => <FormSelect {...field} name="bankId" options={options.banks} defaultValue={listing?.bankId} />}
          </Field>
          <Field label="City" error={errorFor('cityId')} required>
            {(field) => <FormSelect {...field} name="cityId" options={options.cities} defaultValue={listing?.cityId} />}
          </Field>
          <Field label="Asset type" error={errorFor('assetType')} required>
            {(field) => (
              <FormSelect {...field} name="assetType" options={toOptions(ASSET_TYPE_LABEL)} defaultValue={listing?.assetType ?? 'residential'} />
            )}
          </Field>
          <Field label="Category" error={errorFor('categoryId')}>
            {(field) => (
              <FormSelect {...field} name="categoryId" options={options.categories} defaultValue={listing?.categoryId} noChoice="No category" />
            )}
          </Field>
          <Field label="Sale type" error={errorFor('saleType')}>
            {(field) => <FormSelect {...field} name="saleType" options={toOptions(SALE_TYPE_LABEL)} defaultValue={listing?.saleType ?? 'sarfaesi'} />}
          </Field>
          <Field label="Possession" error={errorFor('possessionType')}>
            {(field) => (
              <FormSelect {...field} name="possessionType" options={toOptions(POSSESSION_LABEL)} defaultValue={listing?.possessionType ?? 'physical'} />
            )}
          </Field>
          {input('locality', 'Locality', { defaultValue: listing?.locality ?? '', maxLength: 120 })}
          {input('pincode', 'PIN code', { defaultValue: listing?.pincode ?? '', inputMode: 'numeric', maxLength: 6 })}
          {input('buildingName', 'Building or project', { defaultValue: listing?.buildingName ?? '', maxLength: 160 })}
          {input('addressLine', 'Address', { defaultValue: listing?.addressLine ?? '', maxLength: 300 }, 'Shown to entitled viewers only.')}
          {input('areaValue', 'Area', { defaultValue: listing?.areaValue ?? '', type: 'number', min: 0, step: 'any' }, 'As the notice quotes it.')}
          <Field label="Area unit" error={errorFor('areaUnit')}>
            {(field) => <FormSelect {...field} name="areaUnit" options={toOptions(AREA_UNIT_LABEL)} defaultValue={listing?.areaUnit ?? 'sqft'} />}
          </Field>
          {input('borrowerName', 'Borrower', { defaultValue: listing?.borrowerName ?? '', maxLength: 160, autoComplete: 'off' }, 'Personal data. Never public.')}
          {listing
            ? input(
                'slug',
                'Page address',
                { defaultValue: listing.slug, maxLength: 200, autoComplete: 'off' },
                listing.slugFrozen ? 'The old address will redirect here.' : 'Follows the title until first publish.',
              )
            : null}
        </div>

        <FormCheckbox name="isFeatured" label="Feature on the homepage" defaultChecked={listing?.isFeatured} />

        <div className="flex items-center gap-4">
          <Button type="submit" disabled={pending}>
            {pending ? 'Saving…' : listing ? 'Save details' : 'Create draft'}
          </Button>
          <p role="status" className="text-sm text-success-500">
            {saved ? 'Saved' : ''}
          </p>
        </div>
      </Card>
    </form>
  );
}
