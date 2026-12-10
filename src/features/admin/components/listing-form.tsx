'use client';

import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Field } from '@/components/ui/field';
import { FormAlert } from '@/components/ui/form-alert';
import { FormCheckbox } from '@/components/ui/form-checkbox';
import { FormSelect, NO_CHOICE } from '@/components/ui/form-select';
import { Input, Textarea } from '@/components/ui/input';
import type { ListingFormOptions } from '@/domain/admin/catalog';
import type { AdminListingDetail } from '@/domain/admin/listing';
import {
  AREA_UNIT_LABEL,
  ASSET_TYPE_LABEL,
  INDIAN_STATES,
  POSSESSION_LABEL,
  SALE_TYPE_LABEL,
  type AssetType,
} from '@/domain/listing';
import {
  ASSET_PROFILES,
  attributeErrorKey,
  COORDINATE_DECIMALS,
  type AttributeField,
  type AttributeValue,
  type ListingAttributes,
} from '@/domain/listing-attributes';
import { LISTING_EXAMPLES } from '@/domain/listing-examples';
import { number, text, useApiRequest } from '@/lib/use-api-request';
import { createAdminListingSchema, updateAdminListingSchema } from '@/lib/validation/admin-listing';
import { stateAt } from '../india-geo';

const LocationMap = dynamic(() => import('./location-map'), {
  ssr: false,
  loading: () => <div className="h-full w-full animate-pulse bg-ink-100" />,
});

const toOptions = (labels: Record<string, string>) => Object.entries(labels).map(([value, label]) => ({ value, label }));
const choice = (form: FormData, name: string) => {
  const value = text(form, name);
  return !value || value === NO_CHOICE ? null : value;
};
/** Amber text fails contrast on white; the soft fill carries the colour instead. */
const WARNING = 'inline-block rounded-btn bg-warning-soft px-2 py-1 text-ink-800';
const BOOLEAN_OPTIONS = [
  { value: 'yes', label: 'Yes' },
  { value: 'no', label: 'No' },
];

/** What the form starts from: a stored listing, a blank draft, or an example. */
interface FormValues {
  title: string;
  description: string;
  assetType: AssetType;
  saleType: string;
  possessionType: string;
  categoryId: string;
  bankId: string;
  branchId: string;
  state: string;
  cityId: string;
  locality: string;
  pincode: string;
  addressLine: string;
  buildingName: string;
  borrowerName: string;
  areaValue: string;
  areaUnit: string;
  latitude: string;
  longitude: string;
  attributes: ListingAttributes;
  isFeatured: boolean;
}

function fromListing(listing: AdminListingDetail | undefined): FormValues {
  return {
    title: listing?.title ?? '',
    description: listing?.description ?? '',
    assetType: listing?.assetType ?? 'residential',
    saleType: listing?.saleType ?? 'sarfaesi',
    possessionType: listing?.possessionType ?? 'physical',
    categoryId: listing?.categoryId ?? NO_CHOICE,
    bankId: listing?.bankId ?? '',
    branchId: listing?.branchId ?? NO_CHOICE,
    state: listing?.state ?? '',
    cityId: listing?.cityId ?? '',
    locality: listing?.locality ?? '',
    pincode: listing?.pincode ?? '',
    addressLine: listing?.addressLine ?? '',
    buildingName: listing?.buildingName ?? '',
    borrowerName: listing?.borrowerName ?? '',
    areaValue: listing?.areaValue === null || listing?.areaValue === undefined ? '' : String(listing.areaValue),
    areaUnit: listing?.areaUnit ?? '',
    latitude: listing?.latitude === null || listing?.latitude === undefined ? '' : String(listing.latitude),
    longitude: listing?.longitude === null || listing?.longitude === undefined ? '' : String(listing.longitude),
    attributes: listing?.attributes ?? {},
    isFeatured: listing?.isFeatured ?? false,
  };
}

/** The example for `assetType`, placed in whichever seeded city matches it. */
function fromExample(assetType: AssetType, options: ListingFormOptions, current: FormValues): FormValues {
  const example = LISTING_EXAMPLES[assetType];
  const city = options.cities.find((option) => option.label === example.cityName && option.state === example.state);
  const category = options.categories.find((option) => option.assetType === assetType);
  return {
    ...current,
    title: example.title,
    description: example.description,
    assetType,
    saleType: example.saleType,
    possessionType: example.possessionType,
    categoryId: category?.value ?? NO_CHOICE,
    bankId: current.bankId || options.banks[0]?.value || '',
    // Kept only while the bank is: a branch belongs to one bank.
    branchId: current.bankId ? current.branchId : NO_CHOICE,
    state: city ? example.state : current.state,
    cityId: city?.value ?? current.cityId,
    locality: example.locality,
    pincode: example.pincode,
    addressLine: example.addressLine,
    buildingName: example.buildingName ?? '',
    borrowerName: example.borrowerName,
    areaValue: example.areaValue === null ? '' : String(example.areaValue),
    areaUnit: example.areaUnit ?? '',
    latitude: String(example.latitude),
    longitude: String(example.longitude),
    attributes: example.attributes,
  };
}

/** A coordinate as typed: null when blank, NaN when not a number (the schema says so). */
function coordinate(value: string): number | null {
  return value.trim() === '' ? null : Number(value);
}

/**
 * Create a draft, or edit a listing's own details. Auctions, images and status are
 * separate cards on the edit page.
 *
 * `examples` adds a "Fill with example" button, for testing: it fills every field from
 * `LISTING_EXAMPLES` for the chosen asset type. With `publishedLinks` it also links the
 * published copy of that example, which exists only in the demo database.
 */
export function ListingForm({
  listing,
  options,
  examples,
}: {
  listing?: AdminListingDetail;
  options: ListingFormOptions;
  examples?: { publishedLinks: boolean };
}) {
  const [seed, setSeed] = useState<{ values: FormValues; version: number } | null>(null);
  const values = seed?.values ?? fromListing(listing);
  // A new key remounts the fields with new defaults: after a save (the stored version)
  // and after filling an example (the seed's version).
  const key = `${listing?.updatedAt ?? 'new'}-${seed?.version ?? 0}`;

  return (
    <ListingFormBody
      key={key}
      listing={listing}
      options={options}
      initial={values}
      examples={examples}
      onFillExample={(assetType, current) =>
        setSeed((previous) => ({ values: fromExample(assetType, options, current), version: (previous?.version ?? 0) + 1 }))
      }
      onSaved={() => setSeed(null)}
    />
  );
}

function ListingFormBody({
  listing,
  options,
  initial,
  examples,
  onFillExample,
  onSaved,
}: {
  listing?: AdminListingDetail;
  options: ListingFormOptions;
  initial: FormValues;
  examples?: { publishedLinks: boolean };
  onFillExample: (assetType: AssetType, current: FormValues) => void;
  onSaved: () => void;
}) {
  const router = useRouter();
  const { send, pending, error, fieldErrors } = useApiRequest();
  const [saved, setSaved] = useState(false);

  // The fields others depend on are controlled; the rest are read from the form on submit.
  const [assetType, setAssetType] = useState<AssetType>(initial.assetType);
  const [categoryId, setCategoryId] = useState(initial.categoryId);
  const [bankId, setBankId] = useState(initial.bankId);
  const [branchId, setBranchId] = useState(initial.branchId);
  const [state, setState] = useState(initial.state);
  const [cityId, setCityId] = useState(initial.cityId);
  const [latitude, setLatitude] = useState(initial.latitude);
  const [longitude, setLongitude] = useState(initial.longitude);

  const profile = ASSET_PROFILES[assetType];
  const example = LISTING_EXAMPLES[assetType];

  // Categories of this asset type; all of them when none is (land has no category of its own).
  const fitting = options.categories.filter((category) => category.assetType === assetType);
  const categories = fitting.length > 0 ? fitting : options.categories;

  // Only states with a city to choose, in the map's order and spelling.
  const statesWithCities = new Set(options.cities.map((city) => city.state));
  const states = INDIAN_STATES.filter((name) => statesWithCities.has(name)).map((name) => ({ value: name, label: name }));
  const cities = options.cities.filter((city) => city.state === state);

  // The chosen bank's branches, those in the listing's city first: usually the seller.
  const branches = options.branches
    .filter((branch) => branch.bankId === bankId)
    .sort((a, b) => Number(b.cityId === cityId) - Number(a.cityId === cityId));

  function changeBank(next: string) {
    setBankId(next);
    if (!options.branches.some((branch) => branch.value === branchId && branch.bankId === next)) setBranchId(NO_CHOICE);
  }

  function changeAssetType(next: string) {
    const type = next as AssetType;
    setAssetType(type);
    const nextFitting = options.categories.filter((category) => category.assetType === type);
    if (nextFitting.length > 0 && !nextFitting.some((category) => category.value === categoryId)) setCategoryId(NO_CHOICE);
  }

  function changeState(next: string) {
    setState(next);
    if (!options.cities.some((city) => city.value === cityId && city.state === next)) setCityId('');
  }

  function pick(lat: number, lng: number) {
    // Shown as it will be stored, so the admin sees the precision the public map gets.
    setLatitude(lat.toFixed(COORDINATE_DECIMALS));
    setLongitude(lng.toFixed(COORDINATE_DECIMALS));
    const pinState = stateAt(lat, lng);
    if (!state && pinState && statesWithCities.has(pinState)) changeState(pinState);
  }

  /** The values as they stand, so "Fill with example" keeps what it does not replace. */
  function current(): FormValues {
    return { ...initial, bankId, branchId, state, cityId, assetType };
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaved(false);
    const form = new FormData(event.currentTarget);
    const areaValue = profile.usesArea ? number(form, 'areaValue') : null;

    const attributes: Record<string, AttributeValue> = {};
    for (const field of profile.fields) {
      const raw = text(form, `attr:${field.key}`);
      if (!raw || raw === NO_CHOICE) continue;
      attributes[field.key] = field.kind === 'number' ? Number(raw) : field.kind === 'boolean' ? raw === 'yes' : raw;
    }

    const body = {
      title: text(form, 'title'),
      description: text(form, 'description'),
      assetType,
      saleType: choice(form, 'saleType') ?? undefined,
      possessionType: choice(form, 'possessionType') ?? undefined,
      categoryId: categoryId === NO_CHOICE ? null : categoryId,
      bankId,
      branchId: branchId === NO_CHOICE ? null : branchId,
      cityId,
      addressLine: text(form, 'addressLine'),
      locality: text(form, 'locality'),
      pincode: text(form, 'pincode'),
      areaValue,
      // The unit is always preselected, so on its own it means nothing.
      areaUnit: areaValue === null ? null : choice(form, 'areaUnit'),
      buildingName: profile.usesBuilding ? text(form, 'buildingName') : null,
      borrowerName: text(form, 'borrowerName'),
      latitude: coordinate(latitude),
      longitude: coordinate(longitude),
      attributes,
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
      onSaved();
      router.refresh();
    } else {
      const result = await send<AdminListingDetail>('/api/admin/listings', { body, schema: createAdminListingSchema });
      if (result) router.push(`/admin/listings/${result.data.id}/edit`);
    }
  }

  const errorFor = (name: string) => fieldErrors[name]?.[0];
  const input = (name: keyof FormValues, label: string, props: React.ComponentProps<typeof Input> = {}, hint?: string) => (
    <Field label={label} hint={hint} error={errorFor(name)} required={props.required}>
      {(field) => <Input {...field} name={name} defaultValue={String(initial[name] ?? '')} {...props} />}
    </Field>
  );

  return (
    <form method="post" onSubmit={onSubmit} noValidate className="space-y-gap">
      <FormAlert message={error} />

      {examples ? (
        <ExampleBar
          assetType={assetType}
          publishedLinks={examples.publishedLinks}
          onFill={() => onFillExample(assetType, current())}
        />
      ) : null}

      <Section id="listing-basics" title="Basics">
        {input('title', 'Title', { maxLength: 200, required: true, placeholder: `e.g. ${example.title}` }, 'At least 10 characters. Say what it is and where.')}
        <Field label="Description" hint="Required before publishing. What the notice says about the asset, in plain words." error={errorFor('description')}>
          {(field) => (
            <Textarea {...field} name="description" defaultValue={initial.description} rows={6} placeholder={`e.g. ${example.description}`} />
          )}
        </Field>

        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="Asset type" hint="Changes the details asked for below and shown on the public page." error={errorFor('assetType')} required>
            {(field) => <FormSelect {...field} name="assetType" options={toOptions(ASSET_TYPE_LABEL)} value={assetType} onValueChange={changeAssetType} />}
          </Field>
          <Field label="Category" error={errorFor('categoryId')}>
            {(field) => (
              <FormSelect {...field} name="categoryId" options={categories} value={categoryId} onValueChange={setCategoryId} noChoice="No category" />
            )}
          </Field>
          <Field label="Bank" error={errorFor('bankId')} required>
            {(field) => <FormSelect {...field} name="bankId" options={options.banks} value={bankId} onValueChange={changeBank} />}
          </Field>
          <Field
            label="Branch"
            hint={bankId && branches.length === 0 ? 'This bank has no branches yet. Add them under Banks.' : 'The branch selling it, if the notice names one.'}
            error={errorFor('branchId')}
          >
            {(field) => (
              <FormSelect
                {...field}
                name="branchId"
                options={branches}
                value={branchId}
                onValueChange={setBranchId}
                noChoice="Not named"
                disabled={!bankId || branches.length === 0}
              />
            )}
          </Field>
          <Field label="Sale type" error={errorFor('saleType')}>
            {(field) => <FormSelect {...field} name="saleType" options={toOptions(SALE_TYPE_LABEL)} defaultValue={initial.saleType} />}
          </Field>
          <Field label="Possession" hint="As the notice states it." error={errorFor('possessionType')}>
            {(field) => <FormSelect {...field} name="possessionType" options={toOptions(POSSESSION_LABEL)} defaultValue={initial.possessionType} />}
          </Field>
          {input(
            'borrowerName',
            'Borrower',
            { maxLength: 160, autoComplete: 'off', placeholder: `e.g. ${example.borrowerName}` },
            'Personal data. Shown only to signed-in viewers, never logged.',
          )}
          {listing
            ? (
                <Field
                  label="Page address"
                  hint={listing.slugFrozen ? 'The old address will redirect here.' : 'Follows the title until first publish.'}
                  error={errorFor('slug')}
                >
                  {(field) => <Input {...field} name="slug" defaultValue={listing.slug} maxLength={200} autoComplete="off" />}
                </Field>
              )
            : null}
        </div>
      </Section>

      <Section id="listing-address" title="Address and area">
        <div className="grid gap-5 sm:grid-cols-2">
          <Field
            label="State"
            hint="Named as the homepage map names it. Only states with a city are listed."
            error={errorFor('state')}
            required
          >
            {(field) => <FormSelect {...field} name="state" options={states} value={state} onValueChange={changeState} placeholder="Choose a state…" />}
          </Field>
          <Field
            label="City"
            error={errorFor('cityId')}
            required
            hint={state ? undefined : 'Choose the state first.'}
            action={
              <Link href="/admin/locations" className="text-xs text-brand-600 hover:underline">
                City missing?
              </Link>
            }
          >
            {(field) => (
              <FormSelect
                {...field}
                name="cityId"
                options={cities}
                value={cityId}
                onValueChange={setCityId}
                disabled={!state}
                placeholder={state ? 'Choose a city…' : 'Choose the state first'}
              />
            )}
          </Field>
          {input('locality', 'Locality', { maxLength: 120, placeholder: `e.g. ${example.locality}` }, 'Shown publicly, and part of the page address.')}
          {input('pincode', 'PIN code', { inputMode: 'numeric', maxLength: 6, placeholder: `e.g. ${example.pincode}` })}
          <div className="sm:col-span-2">
            {input('addressLine', 'Full address', { maxLength: 300, placeholder: `e.g. ${example.addressLine}` }, 'Shown to signed-in viewers only.')}
          </div>
          {profile.usesBuilding
            ? input('buildingName', 'Building or project', { maxLength: 160, placeholder: example.buildingName ? `e.g. ${example.buildingName}` : undefined })
            : null}
          {profile.usesArea ? (
            <>
              {input(
                'areaValue',
                'Area',
                { type: 'number', min: 0, step: 'any', placeholder: example.areaValue ? `e.g. ${example.areaValue}` : undefined },
                'As the notice quotes it, in its unit.',
              )}
              <Field label="Area unit" error={errorFor('areaUnit')}>
                {(field) => (
                  <FormSelect
                    // Remounted per type, so a new type starts on the unit its notices use.
                    key={assetType}
                    {...field}
                    name="areaUnit"
                    options={toOptions(AREA_UNIT_LABEL)}
                    defaultValue={initial.assetType === assetType && initial.areaUnit ? initial.areaUnit : profile.defaultAreaUnit}
                  />
                )}
              </Field>
            </>
          ) : (
            <p className="text-meta text-ink-500 sm:col-span-2">
              A {ASSET_TYPE_LABEL[assetType].toLowerCase()} lot has no area or building; the public page leaves them out.
            </p>
          )}
        </div>
      </Section>

      <Section
        id="listing-location"
        title="Map location"
        description="Click the map at the centre of the locality. The pin is public, so do not put it on the building: it is stored to about 100 metres."
      >
        <LocationPicker
          state={state}
          latitude={latitude}
          longitude={longitude}
          onLatitude={setLatitude}
          onLongitude={setLongitude}
          onPick={pick}
          onClear={() => {
            setLatitude('');
            setLongitude('');
          }}
          onUseState={changeState}
          canUseState={(name) => statesWithCities.has(name)}
          error={errorFor('latitude') ?? errorFor('longitude')}
          exampleLocality={`${example.locality}, ${example.cityName}`}
        />
      </Section>

      <Section
        id="listing-details"
        title={profile.detailsHeading}
        description={`Asked for every ${ASSET_TYPE_LABEL[assetType].toLowerCase()} listing and shown on the public page under "${profile.detailsHeading}". Leave out what the notice does not say.`}
      >
        <div className="grid gap-5 sm:grid-cols-2">
          {profile.fields.map((field) => (
            <AttributeInput key={`${assetType}-${field.key}`} field={field} initial={initial.attributes[field.key]} error={errorFor(attributeErrorKey(field.key))} />
          ))}
        </div>
      </Section>

      <Card className="space-y-4 p-card">
        <FormCheckbox name="isFeatured" label="Feature on the homepage" defaultChecked={initial.isFeatured} />
        <div className="flex flex-wrap items-center gap-4">
          <Button type="submit" disabled={pending}>
            {pending ? 'Saving…' : listing ? 'Save details' : 'Create draft'}
          </Button>
          <p role="status" className="text-sm text-success-500">
            {saved ? 'Saved' : ''}
          </p>
          {listing ? null : (
            <p className="text-meta text-ink-500">Next, on the draft: the auction and the bank&apos;s notice, then images.</p>
          )}
        </div>
      </Card>
    </form>
  );
}

function Section({ id, title, description, children }: { id: string; title: string; description?: string; children: ReactNode }) {
  return (
    <Card id={id} className="scroll-mt-24 space-y-5 p-card">
      <div>
        <h2 className="text-h5 font-bold text-ink-900">{title}</h2>
        {description ? <p className="mt-1 text-meta text-ink-500">{description}</p> : null}
      </div>
      {children}
    </Card>
  );
}

function ExampleBar({
  assetType,
  publishedLinks,
  onFill,
}: {
  assetType: AssetType;
  publishedLinks: boolean;
  onFill: (event: React.MouseEvent<HTMLButtonElement>) => void;
}) {
  const example = LISTING_EXAMPLES[assetType];
  return (
    <Card className="flex flex-wrap items-center gap-3 border-dashed p-card">
      <div className="min-w-0 flex-1">
        <p className="text-meta font-medium text-ink-900">Testing</p>
        <p className="text-meta text-ink-500">
          Fills every field with a made-up {ASSET_TYPE_LABEL[assetType].toLowerCase()} listing. Change the asset type first for another kind.
        </p>
      </div>
      {publishedLinks ? (
        <Link href={`/listings/${example.slug}`} target="_blank" className="text-meta text-brand-600 hover:underline">
          Open the published example
        </Link>
      ) : null}
      <Button type="button" variant="outline" size="sm" onClick={onFill}>
        Fill with example
      </Button>
    </Card>
  );
}

function AttributeInput({ field, initial, error }: { field: AttributeField; initial: AttributeValue | undefined; error?: string }) {
  const name = `attr:${field.key}`;
  const exampleText =
    field.kind === 'select' ? field.options[field.example] : field.kind === 'boolean' ? (field.example ? 'Yes' : 'No') : String(field.example);
  const hint = [field.hint, `Example: ${exampleText}${field.kind === 'number' && field.unit ? ` ${field.unit}` : ''}.`].filter(Boolean).join(' ');
  const label = field.kind === 'number' && field.unit ? `${field.label} (${field.unit})` : field.label;

  return (
    <Field label={label} hint={hint} error={error}>
      {(props) => {
        switch (field.kind) {
          case 'number':
            return (
              <Input
                {...props}
                name={name}
                type="number"
                inputMode={field.decimals === 0 ? 'numeric' : 'decimal'}
                min={field.min}
                max={field.max}
                step={field.decimals === 0 ? 1 : 10 ** -field.decimals}
                defaultValue={typeof initial === 'number' ? String(initial) : ''}
              />
            );
          case 'text':
            return <Input {...props} name={name} maxLength={field.maxLength} defaultValue={typeof initial === 'string' ? initial : ''} autoComplete="off" />;
          case 'select':
            return (
              <FormSelect
                {...props}
                name={name}
                options={toOptions(field.options)}
                defaultValue={typeof initial === 'string' ? initial : undefined}
                noChoice="Not stated"
              />
            );
          case 'boolean':
            return (
              <FormSelect
                {...props}
                name={name}
                options={BOOLEAN_OPTIONS}
                defaultValue={initial === true ? 'yes' : initial === false ? 'no' : undefined}
                noChoice="Not stated"
              />
            );
        }
      }}
    </Field>
  );
}

function LocationPicker({
  state,
  latitude,
  longitude,
  onLatitude,
  onLongitude,
  onPick,
  onClear,
  onUseState,
  canUseState,
  error,
  exampleLocality,
}: {
  state: string;
  latitude: string;
  longitude: string;
  onLatitude: (value: string) => void;
  onLongitude: (value: string) => void;
  onPick: (lat: number, lng: number) => void;
  onClear: () => void;
  onUseState: (state: string) => void;
  canUseState: (state: string) => boolean;
  error?: string;
  exampleLocality: string;
}) {
  const lat = coordinate(latitude);
  const lng = coordinate(longitude);
  const valid = lat !== null && lng !== null && Number.isFinite(lat) && Number.isFinite(lng);
  const pinState = valid ? stateAt(lat, lng) : null;

  let status: ReactNode;
  if (!valid) {
    status = <span className="text-ink-500">No pin yet. Without one the public page shows no map.</span>;
  } else if (!pinState) {
    status = <span className={WARNING}>That point is not inside any Indian state. Check it.</span>;
  } else if (state && pinState !== state) {
    status = (
      <span className={WARNING}>
        The pin is in {pinState}, but the state above is {state}.{' '}
        {canUseState(pinState) ? (
          <button type="button" className="font-medium text-brand-600 underline" onClick={() => onUseState(pinState)}>
            Use {pinState}
          </button>
        ) : null}
      </span>
    );
  } else {
    status = <span className="text-success-500">The pin is in {pinState}.</span>;
  }

  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_16rem]">
      <div className="h-72 overflow-hidden rounded-card border border-border-subtle sm:h-80">
        <LocationMap latitude={valid ? lat : null} longitude={valid ? lng : null} focusState={state || null} onPick={onPick} />
      </div>
      <div className="space-y-4">
        <Field label="Latitude" error={error} hint="Or type it, e.g. from a map app.">
          {(field) => (
            <Input {...field} name="latitude" inputMode="decimal" value={latitude} onChange={(event) => onLatitude(event.target.value)} placeholder="e.g. 21.251" />
          )}
        </Field>
        <Field label="Longitude">
          {(field) => (
            <Input {...field} name="longitude" inputMode="decimal" value={longitude} onChange={(event) => onLongitude(event.target.value)} placeholder="e.g. 81.660" />
          )}
        </Field>
        <p aria-live="polite" className="text-meta">
          {status}
        </p>
        <p className="text-xs text-ink-500">Example: the centre of {exampleLocality}.</p>
        {valid ? (
          <Button type="button" variant="ghost" size="sm" onClick={onClear}>
            Remove pin
          </Button>
        ) : null}
      </div>
    </div>
  );
}
