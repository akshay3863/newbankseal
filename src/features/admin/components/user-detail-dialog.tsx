'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useRef, type ReactNode } from 'react';
import { X } from 'lucide-react';

/**
 * The user list's "View" popup, on a native modal `<dialog>`: the browser supplies the
 * top layer, focus trapping, Escape to close and returning focus.
 *
 * The content is rendered on the server from `?view=<id>`, so the popup is a link that
 * can be opened in a new tab or shared with another admin. Closing it drops the
 * parameter and returns to the list as it was.
 */
export function UserDetailDialog({
  title,
  closeHref,
  children,
}: {
  title: string;
  closeHref: string;
  children: ReactNode;
}) {
  const router = useRouter();
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
    // A modal dialog does not stop the page behind it scrolling.
    const root = document.documentElement;
    const previous = root.style.overflow;
    root.style.overflow = 'hidden';
    return () => {
      root.style.overflow = previous;
    };
  }, []);

  function onClose() {
    router.replace(closeHref, { scroll: false });
  }

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="user-detail-title"
      onClose={onClose}
      // A click on the backdrop lands on the dialog element itself.
      onClick={(event) => {
        if (event.target === event.currentTarget) event.currentTarget.close();
      }}
      className="m-auto max-h-[90dvh] w-[min(40rem,calc(100vw-2rem))] max-w-none overflow-y-auto overscroll-contain rounded-card bg-surface p-0 text-ink-800 shadow-xl backdrop:bg-ink-950/60"
    >
      <div className="sticky top-0 z-10 flex items-center justify-between gap-4 border-b border-border-subtle bg-surface px-card py-3">
        <h2 id="user-detail-title" className="text-h5 font-bold text-ink-900">
          {title}
        </h2>
        <button
          type="button"
          onClick={() => dialogRef.current?.close()}
          aria-label="Close user details"
          className="inline-flex size-control shrink-0 items-center justify-center rounded-full text-ink-500 transition-colors hover:bg-ink-100 hover:text-ink-900 focus-visible:outline-2 focus-visible:outline-brand-600"
        >
          <X className="size-5" aria-hidden="true" />
        </button>
      </div>
      <div className="p-card">{children}</div>
    </dialog>
  );
}
