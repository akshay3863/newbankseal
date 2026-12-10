/**
 * `npm run dev:demo` — the site on port 3001 with dummy data and no real services.
 *
 * Next gives the process environment priority over `.env.local`, so everything that file
 * points at production is overridden here: the database, image uploads and email. The
 * database URL names nothing, so even if the in-memory database failed to start, the app
 * could not fall back to Neon.
 */
import { spawn } from 'node:child_process';
import { rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { generateVAPIDKeys } from 'web-push';

const port = process.env.PORT ?? '3001';
const origin = `http://localhost:${port}`;
const nowhere = 'postgres://demo:demo@demo.invalid/demo';

// Browser notifications work out of the box: a throwaway key pair, unless one is set.
// Subscriptions live in the in-memory database, so they end with the run anyway.
const vapid = process.env.VAPID_PUBLIC_KEY ? null : generateVAPIDKeys();

// Cached pages hold ids from the last run's database, which no longer exists.
rmSync('.next-demo/cache/fetch-cache', { recursive: true, force: true });

// Next's own entry point, run by this same Node, rather than `npx next`. On Windows
// `npx` is `npx.cmd`, which `spawn` cannot find without a shell (ENOENT), and since
// Node 20.12 will not run without one at all. Going through Node needs neither.
const nextBin = createRequire(import.meta.url).resolve('next/dist/bin/next');

spawn(process.execPath, [nextBin, 'dev', '-p', port], {
  stdio: 'inherit',
  env: {
    ...process.env,
    DEMO_DATABASE: 'true',
    DATABASE_URL: nowhere,
    DATABASE_URL_UNPOOLED: nowhere,
    APP_URL: origin,
    NEXT_PUBLIC_APP_URL: origin,
    // Needs no `.env.local`, so it also runs in CI and on a fresh checkout.
    SESSION_SECRET: 'demo-session-secret-for-local-use-only',
    CSRF_SECRET: 'demo-csrf-secret-for-local-use-only',
    EMAIL_PROVIDER: 'console',
    // To run a scheduled job by hand: curl -X POST -H "Authorization: Bearer <this>" …
    CRON_SECRET: 'demo-cron-secret-for-local-use-only',
    CLOUDINARY_URL: '',
    ...(vapid
      ? { VAPID_PUBLIC_KEY: vapid.publicKey, VAPID_PRIVATE_KEY: vapid.privateKey, VAPID_SUBJECT: 'mailto:demo@example.com' }
      : {}),
    // Its own build folder, so it can run beside `npm run dev`.
    NEXT_DIST_DIR: '.next-demo',
  },
}).on('exit', (code) => process.exit(code ?? 0));
