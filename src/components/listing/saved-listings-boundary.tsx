import type { ReactNode } from 'react';
import { logger } from '@/lib/logger';
import { getSessionForChrome } from '@/server/auth/current-user';
import { getSavedListingIds } from '@/server/services/account-service';
import { SavedListingsProvider } from './saved-listings';

/** Supplies every Save button on the page with what the user has already saved. */
export async function SavedListingsBoundary({ children }: { children: ReactNode }) {
  const session = await getSessionForChrome();
  const savedIds = await getSavedListingIds(session).catch((error: unknown) => {
    // Still signed in, so saving still works; the buttons just start out unpressed.
    logger.error('saved_listings.unavailable', { error });
    return [];
  });

  // Keyed on the user, so signing in or out replaces the saved set instead of keeping it.
  return (
    <SavedListingsProvider key={session?.user.id ?? 'signed-out'} initialIds={savedIds}>
      {children}
    </SavedListingsProvider>
  );
}
