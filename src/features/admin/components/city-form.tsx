'use client';

import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { Field } from '@/components/ui/field';
import { FormCheckbox } from '@/components/ui/form-checkbox';
import { FormSelect } from '@/components/ui/form-select';
import { Input } from '@/components/ui/input';
import type { AdminCity } from '@/domain/admin/catalog';
import { INDIAN_STATES } from '@/domain/listing';
import { text, useApiRequest } from '@/lib/use-api-request';
import { createCitySchema, updateCitySchema } from '@/lib/validation/admin-catalog';
import { EditorActions, EditorLayout, Section } from './editor-layout';

const STATE_OPTIONS = INDIAN_STATES.map((state) => ({ value: state, label: state }));

/** What blocks a delete, in words, or null when nothing does. Mirrors the service's check. */
function deleteBlocked(city: AdminCity): string | null {
  const parts = [
    city.totalListings > 0 ? (city.totalListings === 1 ? 'a listing' : `${city.totalListings} listings`) : null,
    city.branchCount > 0 ? (city.branchCount === 1 ? 'a bank branch' : `${city.branchCount} bank branches`) : null,
  ].filter(Boolean);
  return parts.length > 0 ? `It cannot be deleted while it has ${parts.join(' and ')}.` : null;
}

export function CityForm({ city }: { city?: AdminCity }) {
  const router = useRouter();
  const { send, pending, error, fieldErrors } = useApiRequest();
  const [saved, setSaved] = useState(false);
  const errorFor = (name: string) => fieldErrors[name]?.[0];

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaved(false);
    const form = new FormData(event.currentTarget);
    const body = {
      name: text(form, 'name'),
      state: text(form, 'state'),
      isPopular: form.get('isPopular') === 'on',
      ...(city ? {} : { slug: text(form, 'slug') || undefined }),
    };
    const result = await send(city ? `/api/admin/locations/${city.id}` : '/api/admin/locations', {
      method: city ? 'PATCH' : 'POST',
      body,
      schema: city ? updateCitySchema : createCitySchema,
    });
    if (!result) return;
    if (city) {
      setSaved(true);
      router.refresh();
    } else {
      router.push('/admin/locations');
      router.refresh();
    }
  }

  async function remove() {
    if (!city || !window.confirm(`Delete ${city.name}, ${city.state}? This cannot be undone.`)) return;
    if (await send(`/api/admin/locations/${city.id}`, { method: 'DELETE' })) {
      router.push('/admin/locations');
      router.refresh();
    }
  }

  return (
    <EditorLayout
      onSubmit={onSubmit}
      error={error}
      actions={
        <EditorActions
          pending={pending}
          saved={saved}
          saveLabel={city ? 'Save changes' : 'Add city'}
          cancelHref="/admin/locations"
          onDelete={city ? remove : undefined}
          deleteBlocked={city ? deleteBlocked(city) : null}
        />
      }
    >
      <Section title="City" description="Listings and bank branches are placed in a city; their state is the city's.">
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="Name" error={errorFor('name')} required>
            {(field) => <Input {...field} name="name" defaultValue={city?.name} maxLength={120} placeholder="Surat" />}
          </Field>
          <Field
            label="State"
            hint={city && city.totalListings + city.branchCount > 0 ? 'Changing it moves every listing and branch here to the new state.' : undefined}
            error={errorFor('state')}
            required
          >
            {(field) => <FormSelect {...field} name="state" defaultValue={city?.state} placeholder="Choose a state" options={STATE_OPTIONS} />}
          </Field>
        </div>
        {city ? null : (
          <Field
            label="Page address"
            hint="Made from the name if left empty, with the state added when another state has a city of this name. It cannot be changed later."
            error={errorFor('slug')}
          >
            {(field) => <Input {...field} name="slug" maxLength={80} placeholder="surat" />}
          </Field>
        )}
        <FormCheckbox name="isPopular" label="Show among popular cities on the homepage" defaultChecked={city?.isPopular} />
      </Section>
    </EditorLayout>
  );
}
