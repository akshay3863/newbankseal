'use client';

import Link from 'next/link';
import type { FormEvent, ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { FormAlert } from '@/components/ui/form-alert';

/**
 * The layout the admin's reference-data forms share (banks, branches, cities): the fields
 * on the left, and a sticky column on the right with the save and delete buttons.
 */

export function Section({ title, description, children }: { title: string; description?: string; children: ReactNode }) {
  return (
    <Card className="space-y-5 p-card">
      <div>
        <h2 className="text-h5 font-bold text-ink-900">{title}</h2>
        {description ? <p className="mt-1 text-meta text-ink-500">{description}</p> : null}
      </div>
      {children}
    </Card>
  );
}

/** `side` sits above the buttons: a bank's logo, for instance. */
export function EditorLayout({
  onSubmit,
  error,
  side,
  actions,
  children,
}: {
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  error: string | null;
  side?: ReactNode;
  actions: ReactNode;
  children: ReactNode;
}) {
  return (
    <form method="post" onSubmit={onSubmit} noValidate className="grid items-start gap-gap xl:grid-cols-[minmax(0,1fr)_20rem]">
      <div className="min-w-0 space-y-gap">
        <FormAlert message={error} />
        {children}
      </div>
      <div className="space-y-gap xl:sticky xl:top-6">
        {side}
        <Card className="space-y-3 p-card">{actions}</Card>
      </div>
    </form>
  );
}

/** Save, delete and a quiet "Saved" for screen readers and eyes alike. */
export function EditorActions({
  pending,
  saved,
  saveLabel,
  cancelHref,
  onDelete,
  deleteBlocked,
}: {
  pending: boolean;
  saved: boolean;
  saveLabel: string;
  cancelHref: string;
  onDelete?: () => void;
  /** Why delete is unavailable, shown in place of the button. */
  deleteBlocked?: string | null;
}) {
  return (
    <>
      <div className="flex flex-col gap-2">
        <Button type="submit" disabled={pending}>
          {pending ? 'Saving…' : saveLabel}
        </Button>
        <Button asChild variant="outline">
          <Link href={cancelHref}>Cancel</Link>
        </Button>
        {onDelete && !deleteBlocked ? (
          <Button variant="ghost" className="text-danger-500" disabled={pending} onClick={onDelete}>
            Delete
          </Button>
        ) : null}
      </div>
      {onDelete && deleteBlocked ? <p className="text-xs text-ink-500">{deleteBlocked}</p> : null}
      <p role="status" className="text-sm text-success-500">
        {saved ? 'Saved' : ''}
      </p>
    </>
  );
}
