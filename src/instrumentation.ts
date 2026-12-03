/**
 * Runs once when the server starts. Only demo mode uses it: `npm run dev:demo` swaps the
 * database for an in-memory one before the first request. The `NEXT_RUNTIME` and
 * `NODE_ENV` checks are written out so production and edge builds drop the import.
 */
export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    if (process.env.NODE_ENV === 'development' && process.env.DEMO_DATABASE === 'true') {
      const { startDemoDatabase } = await import('./db/demo-database');
      await startDemoDatabase();
    }
  }
}
