'use client';

import { FileText, X } from 'lucide-react';
import { useId, useState, type ChangeEvent } from 'react';
import type { FileLink } from '@/domain/job';
import { uploadFile } from '@/lib/upload-file';

/** Choose a file and it uploads at once; the form then submits only its id, through `onChange`. */
export function FileField({
  label,
  hint,
  accept,
  uploadTo,
  value,
  onChange,
  error,
  required,
}: {
  label: string;
  hint?: string;
  accept: string;
  uploadTo: string;
  value: FileLink | null;
  onChange: (file: FileLink | null) => void;
  error?: string;
  required?: boolean;
}) {
  const id = useId();
  const [state, setState] = useState<{ busy: boolean; error?: string }>({ busy: false });

  async function choose(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setState({ busy: true });
    const result = await uploadFile(uploadTo, file);
    setState({ busy: false, error: 'error' in result ? result.error : undefined });
    if ('file' in result) onChange(result.file);
  }

  const problem = state.error ?? error;
  return (
    <div className="space-y-2">
      <label htmlFor={id} className="block text-meta font-medium text-ink-800 sm:text-sm">
        {label}
        {required ? <span className="ml-0.5 text-danger-500" aria-hidden="true">*</span> : null}
      </label>
      <input
        id={id}
        type="file"
        accept={accept}
        onChange={choose}
        disabled={state.busy}
        aria-describedby={`${id}-note`}
        className="block w-full text-sm text-ink-600 file:mr-3 file:h-control-sm file:cursor-pointer file:rounded-btn file:border-0 file:bg-brand-50 file:px-3.5 file:text-meta file:font-medium file:text-brand-600 hover:file:bg-brand-100"
      />
      {value ? (
        <p className="flex items-center gap-2 text-sm text-ink-700">
          <FileText className="size-4 shrink-0 text-ink-400" aria-hidden="true" />
          <span className="truncate">{value.name}</span>
          <button type="button" aria-label={`Remove ${value.name}`} onClick={() => onChange(null)} className="text-ink-400 hover:text-danger-500">
            <X className="size-4" />
          </button>
        </p>
      ) : null}
      <p id={`${id}-note`} role={problem ? 'alert' : 'status'} className={problem ? 'text-xs text-danger-500' : 'text-xs text-ink-500'}>
        {problem ?? (state.busy ? 'Uploading…' : hint)}
      </p>
    </div>
  );
}
