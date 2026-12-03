'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Field } from '@/components/ui/field';
import { FormAlert } from '@/components/ui/form-alert';
import { FormCheckbox } from '@/components/ui/form-checkbox';
import { FormSelect, NO_CHOICE, type SelectOption } from '@/components/ui/form-select';
import { Input } from '@/components/ui/input';
import type { SavedSearch, SavedSearchFilters } from '@/domain/account';
import { INDIAN_STATES, POSSESSION_LABEL, stateSlug } from '@/domain/listing';
import { formatInr } from '@/lib/format';
import { number, text, useApiRequest } from '@/lib/use-api-request';
import { createSavedSearchSchema, updateSavedSearchSchema } from '@/lib/validation/account';

type Options = Record<'cities' | 'banks' | 'categories', SelectOption[]>;

const STATES = INDIAN_STATES.map((name) => ({ value: stateSlug(name), label: name }));
const POSSESSIONS = Object.entries(POSSESSION_LABEL).map(([value, label]) => ({ value, label }));

export function SavedSearches({
  searches,
  options,
  prefill,
}: {
  searches: SavedSearch[];
  options: Options;
  /** Filters carried over from "Save this search" on the browse page. */
  prefill: SavedSearchFilters | null;
}) {
  const [editing, setEditing] = useState<string | null>(prefill || searches.length === 0 ? 'new' : null);

  return (
    <div className="space-y-gap">
      {editing === 'new' ? (
        <SearchForm options={options} filters={prefill ?? {}} onDone={() => setEditing(null)} />
      ) : (
        <Button onClick={() => setEditing('new')}>New search</Button>
      )}
      {searches.map((search) =>
        editing === search.id ? (
          <SearchForm key={search.id} search={search} options={options} filters={search.filters} onDone={() => setEditing(null)} />
        ) : (
          <SearchSummary key={search.id} search={search} options={options} onEdit={() => setEditing(search.id)} />
        ),
      )}
    </div>
  );
}

function describe(filters: SavedSearchFilters, options: Options): string {
  const label = (list: readonly SelectOption[], value?: string) => list.find((option) => option.value === value)?.label ?? value;
  return [
    filters.q && `“${filters.q}”`,
    label(options.cities, filters.city),
    label(STATES, filters.state),
    label(options.banks, filters.bank),
    label(options.categories, filters.category),
    filters.possession && POSSESSION_LABEL[filters.possession],
    filters.minReserveInr !== undefined && `from ${formatInr(filters.minReserveInr)}`,
    filters.maxReserveInr !== undefined && `up to ${formatInr(filters.maxReserveInr)}`,
    filters.auctionWithinDays && `auction within ${filters.auctionWithinDays} days`,
  ]
    .filter(Boolean)
    .join(' · ');
}

function resultsHref({ auctionWithinDays: _days, ...filters }: SavedSearchFilters): string {
  const params = Object.entries(filters).flatMap(([key, value]) => (value === undefined ? [] : [[key, String(value)]]));
  return `/explore?${new URLSearchParams(params)}`;
}

function SearchSummary({ search, options, onEdit }: { search: SavedSearch; options: Options; onEdit: () => void }) {
  const router = useRouter();
  const { send, pending, error } = useApiRequest();

  async function remove() {
    if (!window.confirm(`Delete “${search.name}”?`)) return;
    if (await send(`/api/me/saved-searches/${search.id}`, { method: 'DELETE' })) router.refresh();
  }

  return (
    <Card className="p-card">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="flex flex-wrap items-center gap-2 text-sm font-semibold text-ink-900">
            {search.name}
            <Badge tone={search.alertsEnabled ? 'success' : 'neutral'}>
              {search.alertsEnabled ? `${search.frequency === 'DAILY' ? 'Daily' : 'Weekly'} email` : 'No emails'}
            </Badge>
          </h2>
          <p className="mt-1.5 text-sm text-ink-500">{describe(search.filters, options)}</p>
        </div>
        <div className="flex gap-2">
          <Button asChild variant="soft" size="sm">
            <Link href={resultsHref(search.filters)}>See results</Link>
          </Button>
          <Button variant="outline" size="sm" onClick={onEdit}>
            Edit
          </Button>
          <Button variant="ghost" size="sm" className="text-danger-500" disabled={pending} onClick={remove}>
            Delete
          </Button>
        </div>
      </div>
      <FormAlert message={error} />
    </Card>
  );
}

function SearchForm({
  search,
  options,
  filters,
  onDone,
}: {
  search?: SavedSearch;
  options: Options;
  filters: SavedSearchFilters;
  onDone: () => void;
}) {
  const router = useRouter();
  const { send, pending, error, fieldErrors } = useApiRequest();

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const choice = (name: string) => {
      const value = text(form, name);
      return !value || value === NO_CHOICE ? undefined : value;
    };
    const body = {
      name: text(form, 'name'),
      filters: {
        q: text(form, 'q') || undefined,
        city: choice('city'),
        state: choice('state'),
        bank: choice('bank'),
        category: choice('category'),
        possession: choice('possession'),
        minReserveInr: number(form, 'minReserveInr') ?? undefined,
        maxReserveInr: number(form, 'maxReserveInr') ?? undefined,
        auctionWithinDays: number(form, 'auctionWithinDays') ?? undefined,
      },
      frequency: choice('frequency'),
      alertsEnabled: form.get('alertsEnabled') === 'on',
    };
    const result = search
      ? await send(`/api/me/saved-searches/${search.id}`, { method: 'PATCH', body, schema: updateSavedSearchSchema })
      : await send('/api/me/saved-searches', { body, schema: createSavedSearchSchema });
    if (!result) return;
    onDone();
    // Filters carried over from the browse page are in the URL; leaving them there would
    // offer them again on reload. Either call fetches the new list, and they must not be
    // combined: a refresh right after a navigation reloads the old address and undoes it.
    if (window.location.search) router.replace('/account/saved-searches');
    else router.refresh();
  }

  const select = (name: 'city' | 'state' | 'bank' | 'category' | 'possession', label: string, list: SelectOption[], any: string) => (
    <Field label={label}>{(field) => <FormSelect {...field} name={name} options={list} defaultValue={filters[name]} noChoice={any} />}</Field>
  );
  const amount = (name: 'minReserveInr' | 'maxReserveInr' | 'auctionWithinDays', label: string) => (
    <Field label={label}>
      {(field) => <Input {...field} name={name} type="number" min={0} step={1} inputMode="numeric" defaultValue={filters[name]} />}
    </Field>
  );

  return (
    <Card className="p-card">
      <form method="post" onSubmit={onSubmit} noValidate className="space-y-5">
        {/* Filter errors come back under one key, as the filters are one object. */}
        <FormAlert message={fieldErrors.filters?.[0] ?? error} />
        <Field label="Name this search" error={fieldErrors.name?.[0]} required>
          {(field) => <Input {...field} name="name" defaultValue={search?.name} maxLength={80} placeholder="Flats in Pune" />}
        </Field>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="Words to look for">{(field) => <Input {...field} name="q" defaultValue={filters.q} maxLength={120} />}</Field>
          {select('category', 'Category', options.categories, 'Any category')}
          {select('city', 'City', options.cities, 'Any city')}
          {select('state', 'State', STATES, 'Any state')}
          {select('bank', 'Bank', options.banks, 'Any bank')}
          {select('possession', 'Possession', POSSESSIONS, 'Any possession')}
          {amount('minReserveInr', 'Minimum reserve (₹)')}
          {amount('maxReserveInr', 'Maximum reserve (₹)')}
          {amount('auctionWithinDays', 'Auction within (days)')}
          <Field label="Email me">
            {(field) => (
              <FormSelect
                {...field}
                name="frequency"
                defaultValue={search?.frequency ?? 'DAILY'}
                options={[
                  { value: 'DAILY', label: 'Daily' },
                  { value: 'WEEKLY', label: 'Weekly' },
                ]}
              />
            )}
          </Field>
        </div>
        <FormCheckbox name="alertsEnabled" label="Email me new auctions that match" defaultChecked={search?.alertsEnabled} />
        <div className="flex gap-2">
          <Button type="submit" disabled={pending}>
            {pending ? 'Saving…' : 'Save search'}
          </Button>
          <Button variant="ghost" onClick={onDone}>
            Close
          </Button>
        </div>
      </form>
    </Card>
  );
}
