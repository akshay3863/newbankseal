'use client';

import { useRouter } from 'next/navigation';
import { createContext, useContext, useState, type ReactNode } from 'react';
import { track } from '@/lib/analytics';
import { apiFetch } from '@/lib/csrf-client';

interface SavedListings {
  isSaved: (listingId: string) => boolean;
  toggle: (listingId: string, listingPath: string) => Promise<void>;
}

const Context = createContext<SavedListings | null>(null);

/**
 * Which listings the user has saved, for every Save button on the page. Read once on the
 * server (`SavedListingsBoundary`), so buttons render in the right state from the start and
 * the same listing shown twice stays in step.
 *
 * `initialIds` is null when signed out.
 */
export function SavedListingsProvider({ initialIds, children }: { initialIds: string[] | null; children: ReactNode }) {
  const router = useRouter();
  const [saved, setSaved] = useState(() => new Set(initialIds));

  function mark(listingId: string, isSaved: boolean) {
    setSaved((current) => {
      const next = new Set(current);
      if (isSaved) next.add(listingId);
      else next.delete(listingId);
      return next;
    });
  }

  async function toggle(listingId: string, listingPath: string) {
    const signIn = () => router.push(`/sign-in?next=${encodeURIComponent(listingPath)}`);
    if (!initialIds) return signIn();

    // Shown at once, and put back if the server disagrees.
    const save = !saved.has(listingId);
    mark(listingId, save);
    const response = await (save
      ? apiFetch('/api/me/saved-listings', { method: 'POST', body: JSON.stringify({ listingId }) })
      : apiFetch(`/api/me/saved-listings/${listingId}`, { method: 'DELETE' })
    ).catch(() => null);
    if (response?.ok) {
      const slug = listingPath.split('/').pop();
      track(save ? 'save_property' : 'unsave_property', slug ? { listing: slug } : {});
      return;
    }
    mark(listingId, !save);
    if (response?.status === 401) signIn();
  }

  return <Context.Provider value={{ isSaved: (id) => saved.has(id), toggle }}>{children}</Context.Provider>;
}

/** The icon and its styling come from the card it sits on. */
export function SaveButton({
  listing,
  className,
  children,
}: {
  listing: { id: string; slug: string; title: string };
  className?: string;
  children: ReactNode;
}) {
  const saved = useContext(Context);
  return (
    <button
      type="button"
      aria-label={`Save ${listing.title}`}
      aria-pressed={saved?.isSaved(listing.id) ?? false}
      onClick={() => saved?.toggle(listing.id, `/listings/${listing.slug}`)}
      className={className}
    >
      {children}
    </button>
  );
}

/** The device's share sheet where there is one, otherwise the link is copied. */
export function ShareButton({
  listing,
  className,
  children,
}: {
  listing: { slug: string; title: string };
  className?: string;
  children: ReactNode;
}) {
  const [copied, setCopied] = useState(false);

  async function share() {
    const url = `${window.location.origin}/listings/${listing.slug}`;
    try {
      if (navigator.share) {
        await navigator.share({ title: listing.title, url });
        track('share', { method: 'native', listing: listing.slug });
      } else {
        await navigator.clipboard.writeText(url);
        track('share', { method: 'copy_link', listing: listing.slug });
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      }
    } catch {
      // Closing the share sheet rejects too; there is nothing to report.
    }
  }

  return (
    <button type="button" aria-label={`Share ${listing.title}`} onClick={share} className={className}>
      {children}
      {copied ? (
        <span role="status" className="absolute top-full right-0 z-20 mt-1 rounded-md bg-ink-900 px-2 py-1 text-2xs whitespace-nowrap text-white">
          Link copied
        </span>
      ) : null}
    </button>
  );
}
