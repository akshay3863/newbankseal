/**
 * Firebase in the browser: the Google sign-in popup.
 *
 * Browser-only. The SDK is imported on first use, not at module load, so it adds nothing
 * to pages that never sign anyone in, and nothing to the server bundle. Firebase is used
 * only to *prove* an email, by producing an ID token; the
 * session is ours, so Firebase's own sign-in is cleared as soon as a token is in hand
 * (`clearFirebaseUser`).
 */
import type { Auth } from 'firebase/auth';
import type { FirebaseWebConfig } from '@/lib/env';

let authPromise: Promise<Auth> | null = null;

async function getFirebaseAuth(config: FirebaseWebConfig): Promise<Auth> {
  authPromise ??= (async () => {
    const [{ getApps, initializeApp }, { getAuth }] = await Promise.all([import('firebase/app'), import('firebase/auth')]);
    const app = getApps()[0] ?? initializeApp(config);
    const auth = getAuth(app);
    // Google's popup in the language the site is written in.
    auth.languageCode = 'en';
    return auth;
  })();
  return authPromise;
}

export interface GoogleProof {
  idToken: string;
  email: string | null;
  name: string | null;
}

/** Open Google's sign-in popup and return the ID token that proves the chosen account. */
export async function proveGoogleAccount(config: FirebaseWebConfig): Promise<GoogleProof> {
  const auth = await getFirebaseAuth(config);
  const { GoogleAuthProvider, signInWithPopup } = await import('firebase/auth');
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  const { user } = await signInWithPopup(auth, provider);
  return { idToken: await user.getIdToken(), email: user.email, name: user.displayName };
}

/**
 * The Google account still signed in to Firebase in this browser, if any — how sign-up
 * picks up where "Continue with Google" left off without the token passing in a URL.
 */
export async function currentGoogleProof(config: FirebaseWebConfig): Promise<GoogleProof | null> {
  const auth = await getFirebaseAuth(config);
  await auth.authStateReady();
  const user = auth.currentUser;
  if (!user || !user.providerData.some((entry) => entry.providerId === 'google.com')) return null;
  return { idToken: await user.getIdToken(), email: user.email, name: user.displayName };
}

/** Drop Firebase's own sign-in once its token has been handed over. */
export async function clearFirebaseUser(config: FirebaseWebConfig): Promise<void> {
  const auth = await getFirebaseAuth(config);
  const { signOut } = await import('firebase/auth');
  await signOut(auth).catch(() => undefined);
}

const SETUP_HINT: Record<string, string> = {
  'auth/operation-not-allowed': 'Firebase setup: enable this sign-in method under Authentication → Sign-in method.',
  'auth/unauthorized-domain': 'Firebase setup: add this domain under Authentication → Settings → Authorised domains.',
};
const SETUP_FALLBACK = 'Firebase setup problem. See the browser console for the error code.';

/** Firebase's error codes as sentences a visitor can act on. */
export function firebaseErrorMessage(error: unknown): string {
  const code = typeof error === 'object' && error !== null && 'code' in error ? String((error as { code: unknown }).code) : '';
  // The friendly sentence hides which of a dozen setup problems it was. In development,
  // name it in the console; production users get the sentence alone.
  if (process.env.NODE_ENV !== 'production') console.warn('[firebase]', code || error);
  switch (code) {
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
      return 'The Google window was closed before signing in finished.';
    case 'auth/popup-blocked':
      return 'Your browser blocked the Google window. Allow pop-ups for this site and try again.';
    case 'auth/too-many-requests':
      return 'Too many attempts. Please wait a few minutes and try again.';
    case 'auth/network-request-failed':
      return 'We could not reach the verification service. Check your connection and try again.';
    case 'auth/operation-not-allowed':
    case 'auth/unauthorized-domain':
    case 'auth/invalid-api-key':
      // Setup problems, which only the site's owner can fix. Developers are told which;
      // a visitor is not handed the project's billing state.
      if (process.env.NODE_ENV !== 'production') return SETUP_HINT[code] ?? SETUP_FALLBACK;
      return 'Verification is not available right now. Please try again later.';
    default:
      return 'Something went wrong. Please try again.';
  }
}
