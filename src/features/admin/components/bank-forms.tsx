'use client';

import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { ImagePlus } from 'lucide-react';
import { useId, useState, type ChangeEvent, type DragEvent, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Field } from '@/components/ui/field';
import { FormSelect, NO_CHOICE, type SelectOption } from '@/components/ui/form-select';
import { Input, Textarea } from '@/components/ui/input';
import type { AdminBank, AdminBranch } from '@/domain/admin/catalog';
import { INDIAN_STATES } from '@/domain/listing';
import { IMAGE_TYPES } from '@/lib/file-types';
import { uploadFile } from '@/lib/upload-file';
import { number, text, useApiRequest } from '@/lib/use-api-request';
import { createBankSchema, createBranchSchema, updateBankSchema, updateBranchSchema } from '@/lib/validation/admin-catalog';
import { EditorActions, EditorLayout, Section } from './editor-layout';

type Errors = (name: string) => string | undefined;

const SLUG_HINT = 'Made from the name if left empty. It cannot be changed later.';
const STATE_OPTIONS = INDIAN_STATES.map((state) => ({ value: state, label: state }));

/** A select's value, with the explicit "not given" choice read as empty. */
function choice(form: FormData, name: string): string {
  const value = text(form, name);
  return !value || value === NO_CHOICE ? '' : value;
}

// --- Logo -----------------------------------------------------------------------------

/**
 * A drop zone that shows the logo in use. Choosing a file uploads it at once; the bank
 * form then saves only its address, so nothing changes on the site until Save.
 */
function LogoBox({ value, onChange, error }: { value: string | null; onChange: (url: string | null) => void; error?: string }) {
  const id = useId();
  const [state, setState] = useState<{ busy: boolean; error?: string }>({ busy: false });
  const [dragging, setDragging] = useState(false);

  async function upload(file: File | undefined) {
    if (!file) return;
    if (!(IMAGE_TYPES as readonly string[]).includes(file.type)) {
      setState({ busy: false, error: 'Use a PNG, JPEG or WebP image.' });
      return;
    }
    setState({ busy: true });
    const result = await uploadFile('/api/admin/banks/logo', file);
    setState({ busy: false, error: 'error' in result ? result.error : undefined });
    if ('file' in result) onChange(`/files/${result.file.id}`);
  }

  function choose(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    void upload(file);
  }

  function drop(event: DragEvent<HTMLLabelElement>) {
    event.preventDefault();
    setDragging(false);
    void upload(event.dataTransfer.files[0]);
  }

  const problem = state.error ?? error;
  return (
    <Card className="space-y-3 p-card">
      <h2 className="text-h5 font-bold text-ink-900">Logo</h2>
      <label
        htmlFor={id}
        onDragOver={(event) => {
          event.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={drop}
        className={
          'relative flex aspect-square w-full cursor-pointer flex-col items-center justify-center gap-2 overflow-hidden rounded-card border-2 border-dashed text-center transition-colors focus-within:ring-2 focus-within:ring-brand-500/30 ' +
          (dragging ? 'border-brand-500 bg-brand-50' : 'border-ink-200 bg-ink-50 hover:border-brand-300 hover:bg-brand-50')
        }
      >
        {value ? (
          <span className="absolute inset-6 rounded-md bg-surface">
            <Image src={value} alt="Current logo" fill sizes="16rem" className="object-contain p-3" />
          </span>
        ) : (
          <>
            <ImagePlus className="size-8 text-ink-400" aria-hidden="true" />
            <span className="px-4 text-sm font-medium text-brand-600">{state.busy ? 'Uploading…' : 'Upload logo'}</span>
            <span className="px-4 text-xs text-ink-500">Drop an image here or click to choose</span>
          </>
        )}
        <input
          id={id}
          type="file"
          accept={IMAGE_TYPES.join(',')}
          onChange={choose}
          disabled={state.busy}
          aria-describedby={`${id}-note`}
          className="sr-only"
        />
      </label>
      {value ? (
        <div className="flex gap-2">
          <Button asChild size="sm" variant="outline" className="flex-1">
            <label htmlFor={id} className="cursor-pointer">
              {state.busy ? 'Uploading…' : 'Replace'}
            </label>
          </Button>
          <Button size="sm" variant="ghost" className="text-danger-500" onClick={() => onChange(null)} disabled={state.busy}>
            Remove
          </Button>
        </div>
      ) : null}
      <p id={`${id}-note`} role={problem ? 'alert' : 'status'} className={problem ? 'text-xs text-danger-500' : 'text-xs text-ink-500'}>
        {problem ?? (state.busy ? 'Uploading…' : 'Square PNG, JPEG or WebP, up to 4 MB. A transparent background looks best.')}
      </p>
    </Card>
  );
}

// --- Bank -----------------------------------------------------------------------------

export function BankForm({ bank }: { bank?: AdminBank }) {
  const router = useRouter();
  const { send, pending, error, fieldErrors } = useApiRequest();
  const [logo, setLogo] = useState<string | null>(bank?.logoUrl ?? null);
  const [saved, setSaved] = useState(false);
  const errorFor: Errors = (name) => fieldErrors[name]?.[0];

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaved(false);
    const form = new FormData(event.currentTarget);
    const body = {
      name: text(form, 'name'),
      ...(bank ? {} : { slug: text(form, 'slug') || undefined }),
      shortName: text(form, 'shortName'),
      about: text(form, 'about'),
      website: text(form, 'website'),
      logoUrl: logo,
      addressLine: text(form, 'addressLine'),
      city: text(form, 'city'),
      state: choice(form, 'state'),
      pincode: text(form, 'pincode'),
      contactName: text(form, 'contactName'),
      contactPhone: text(form, 'contactPhone'),
      contactEmail: text(form, 'contactEmail'),
      displayOrder: number(form, 'displayOrder') ?? 0,
    };
    const result = await send<{ id: string }>(bank ? `/api/admin/banks/${bank.id}` : '/api/admin/banks', {
      method: bank ? 'PATCH' : 'POST',
      body,
      schema: bank ? updateBankSchema : createBankSchema,
    });
    if (!result) return;
    if (bank) {
      setSaved(true);
      router.refresh();
    } else {
      // Straight on to its branches: a new bank usually comes with a list of them.
      router.push(`/admin/banks/${result.data.id}/branches`);
    }
  }

  async function remove() {
    if (!bank) return;
    const branches = bank.branchCount === 0 ? '' : bank.branchCount === 1 ? ' and its branch' : ` and its ${bank.branchCount} branches`;
    if (!window.confirm(`Delete ${bank.name}${branches}? This cannot be undone.`)) return;
    if (await send(`/api/admin/banks/${bank.id}`, { method: 'DELETE' })) {
      router.push('/admin/banks');
      router.refresh();
    }
  }

  const input = (name: keyof AdminBank, label: string, props: React.ComponentProps<typeof Input> = {}, hint?: string) => (
    <Field label={label} hint={hint} error={errorFor(name)} required={props.required}>
      {(field) => <Input {...field} name={name} defaultValue={(bank?.[name] as string | number | null | undefined) ?? ''} {...props} />}
    </Field>
  );

  return (
    <EditorLayout
      onSubmit={onSubmit}
      error={error}
      side={<LogoBox value={logo} onChange={setLogo} error={errorFor('logoUrl')} />}
      actions={
        <EditorActions
          pending={pending}
          saved={saved}
          saveLabel={bank ? 'Save changes' : 'Add bank'}
          cancelHref="/admin/banks"
          onDelete={bank ? remove : undefined}
          deleteBlocked={
            bank && bank.totalListings > 0
              ? `It cannot be deleted while ${bank.totalListings === 1 ? 'a listing names' : `${bank.totalListings} listings name`} it.`
              : null
          }
        />
      }
    >
      <Section title="Bank details">
        <div className="grid gap-5 sm:grid-cols-2">
          {input('name', 'Name', { required: true, maxLength: 160, placeholder: 'State Bank of India' })}
          {input('shortName', 'Short name', { maxLength: 40, placeholder: 'SBI' })}
        </div>
        {bank ? null : input('slug', 'Page address', { maxLength: 80, placeholder: 'state-bank-of-india' }, SLUG_HINT)}
        <Field label="About" hint="A line or two for the bank's page. Optional." error={errorFor('about')}>
          {(field) => <Textarea {...field} name="about" defaultValue={bank?.about ?? ''} maxLength={600} rows={3} />}
        </Field>
        <div className="grid gap-5 sm:grid-cols-2">
          {input('website', 'Website', { type: 'url', placeholder: 'https://', maxLength: 200 })}
          {input('displayOrder', 'Order in lists', { type: 'number', min: 0, inputMode: 'numeric' }, 'Lower comes first.')}
        </div>
      </Section>

      <Section title="Head office" description="Shown on the bank's public page.">
        {input('addressLine', 'Address', { maxLength: 240, placeholder: 'Building, street, area', autoComplete: 'street-address' })}
        <div className="grid gap-5 sm:grid-cols-3">
          {input('city', 'City', { maxLength: 120, autoComplete: 'address-level2' })}
          <Field label="State" error={errorFor('state')}>
            {(field) => <FormSelect {...field} name="state" defaultValue={bank?.state} noChoice="Not given" options={STATE_OPTIONS} />}
          </Field>
          {input('pincode', 'PIN code', { inputMode: 'numeric', maxLength: 6, pattern: '[0-9]{6}', autoComplete: 'postal-code' })}
        </div>
      </Section>

      <Section title="Auction desk contact" description="Shown only to signed-in users entitled to it, never on public pages.">
        {input('contactName', 'Contact name', { maxLength: 120 })}
        <div className="grid gap-5 sm:grid-cols-2">
          {input('contactPhone', 'Phone', { type: 'tel', maxLength: 20 })}
          {input('contactEmail', 'Email', { type: 'email', maxLength: 320 })}
        </div>
      </Section>
    </EditorLayout>
  );
}

// --- Branch ---------------------------------------------------------------------------

export function BranchForm({
  bank,
  branch,
  cities,
}: {
  bank: { id: string; name: string };
  branch?: AdminBranch;
  /** Every city with its state. Only the city is stored: the state is always the city's. */
  cities: ReadonlyArray<SelectOption & { state: string }>;
}) {
  const router = useRouter();
  const { send, pending, error, fieldErrors } = useApiRequest();
  const [saved, setSaved] = useState(false);
  const [state, setState] = useState(branch?.state ?? '');
  const [cityId, setCityId] = useState(branch?.cityId ?? '');
  const errorFor: Errors = (name) => fieldErrors[name]?.[0];

  // Only states with a city to choose; the city list then narrows to the chosen state.
  const statesWithCities = new Set(cities.map((city) => city.state));
  const states = INDIAN_STATES.filter((name) => statesWithCities.has(name)).map((name) => ({ value: name, label: name }));
  const citiesInState = cities.filter((city) => city.state === state);

  function changeState(next: string) {
    setState(next);
    if (!cities.some((city) => city.value === cityId && city.state === next)) setCityId('');
  }

  const listPath = `/admin/banks/${bank.id}/branches`;
  const api = `/api/admin/banks/${bank.id}/branches`;

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaved(false);
    const form = new FormData(event.currentTarget);
    const body = {
      name: text(form, 'name'),
      cityId,
      ...(branch ? {} : { slug: text(form, 'slug') || undefined }),
      ifsc: text(form, 'ifsc'),
      addressLine: text(form, 'addressLine'),
      pincode: text(form, 'pincode'),
      phone: text(form, 'phone'),
      email: text(form, 'email'),
    };
    const result = await send(branch ? `${api}/${branch.id}` : api, {
      method: branch ? 'PATCH' : 'POST',
      body,
      schema: branch ? updateBranchSchema : createBranchSchema,
    });
    if (!result) return;
    if (branch) {
      setSaved(true);
      router.refresh();
    } else {
      router.push(listPath);
      router.refresh();
    }
  }

  async function remove() {
    if (!branch || !window.confirm(`Delete the ${branch.name} branch? This cannot be undone.`)) return;
    if (await send(`${api}/${branch.id}`, { method: 'DELETE' })) {
      router.push(listPath);
      router.refresh();
    }
  }

  const input = (name: keyof AdminBranch, label: string, props: React.ComponentProps<typeof Input> = {}, hint?: string) => (
    <Field label={label} hint={hint} error={errorFor(name)} required={props.required}>
      {(field) => <Input {...field} name={name} defaultValue={(branch?.[name] as string | null | undefined) ?? ''} {...props} />}
    </Field>
  );

  return (
    <EditorLayout
      onSubmit={onSubmit}
      error={error}
      actions={
        <EditorActions
          pending={pending}
          saved={saved}
          saveLabel={branch ? 'Save changes' : 'Add branch'}
          cancelHref={listPath}
          onDelete={branch ? remove : undefined}
          deleteBlocked={
            branch && branch.listingCount > 0
              ? `It cannot be deleted while ${branch.listingCount === 1 ? 'a listing names' : `${branch.listingCount} listings name`} it.`
              : null
          }
        />
      }
    >
      <Section title="Branch" description={`A branch of ${bank.name}.`}>
        <div className="grid gap-5 sm:grid-cols-2">
          {input('name', 'Branch name', { required: true, maxLength: 120, placeholder: 'Vachhra' })}
          {input('ifsc', 'IFSC', { maxLength: 11, placeholder: 'SBIN0001234', autoCapitalize: 'characters' }, 'Optional.')}
        </div>
        {branch ? null : input('slug', 'Page address', { maxLength: 80 }, SLUG_HINT)}
      </Section>

      <Section title="Address and contact" description="Phone and email are for admins only and are not shown on the public bank page.">
        {input('addressLine', 'Address', { maxLength: 240, placeholder: 'Building, street, area', autoComplete: 'street-address' })}
        <div className="grid gap-5 sm:grid-cols-3">
          <Field label="State" required>
            {(field) => <FormSelect {...field} name="state" value={state} onValueChange={changeState} placeholder="Choose a state" options={states} />}
          </Field>
          <Field label="City" hint={state ? undefined : 'Choose the state first.'} error={errorFor('cityId')} required>
            {(field) => (
              <FormSelect
                {...field}
                name="cityId"
                value={cityId}
                onValueChange={setCityId}
                placeholder="Choose a city"
                options={citiesInState}
                disabled={!state}
              />
            )}
          </Field>
          {input('pincode', 'PIN code', { inputMode: 'numeric', maxLength: 6, pattern: '[0-9]{6}', autoComplete: 'postal-code' })}
        </div>
        <div className="grid gap-5 sm:grid-cols-2">
          {input('phone', 'Phone', { type: 'tel', maxLength: 20 }, 'Optional.')}
          {input('email', 'Email', { type: 'email', maxLength: 320, autoComplete: 'off' }, 'Optional.')}
        </div>
      </Section>
    </EditorLayout>
  );
}
