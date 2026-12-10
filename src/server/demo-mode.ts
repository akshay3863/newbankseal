import 'server-only';

/**
 * True only under `npm run dev:demo`: a development server on the in-memory database
 * (the same test `src/instrumentation.ts` uses to start it). Testing aids — sample
 * photographs, links to the example listings — are offered only then, so none of them
 * can write dummy content into a real database.
 */
export function isDemoMode(): boolean {
  return process.env.NODE_ENV === 'development' && process.env.DEMO_DATABASE === 'true';
}
