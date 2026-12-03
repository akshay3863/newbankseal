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

const port = process.env.PORT ?? '3001';
const origin = `http://localhost:${port}`;
const nowhere = 'postgres://demo:demo@demo.invalid/demo';

// Cached pages hold ids from the last run's database, which no longer exists.
rmSync('.next-demo/cache/fetch-cache', { recursive: true, force: true });

spawn('npx', ['next', 'dev', '-p', port], {
  stdio: 'inherit',
  env: {
    ...process.env,
    DEMO_DATABASE: 'true',
    DATABASE_URL: nowhere,
    DATABASE_URL_UNPOOLED: nowhere,
    APP_URL: origin,
    NEXT_PUBLIC_APP_URL: origin,
    EMAIL_PROVIDER: 'console',
    CLOUDINARY_URL: '',
    // Its own build folder, so it can run beside `npm run dev`.
    NEXT_DIST_DIR: '.next-demo',
  },
}).on('exit', (code) => process.exit(code ?? 0));
