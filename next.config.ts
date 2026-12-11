import type { NextConfig } from 'next';

/**
 * Security headers applied to every response.
 *
 * `Content-Security-Policy` is intentionally NOT set here — it is emitted per-request
 * from `src/middleware.ts` so that it can carry a fresh nonce. Everything below is
 * request-independent and therefore safe to serve statically.
 */
const securityHeaders = [
  // Stop the browser from MIME-sniffing a response away from the declared content type.
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  // Clickjacking protection (CSP frame-ancestors is the modern equivalent; both are sent).
  { key: 'X-Frame-Options', value: 'DENY' },
  // Don't leak full URLs (which may carry ids) to third parties.
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  // Force HTTPS for 2 years, including subdomains. Only honoured over TLS.
  { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains; preload' },
  // Drop powerful APIs this product never uses.
  {
    key: 'Permissions-Policy',
    value: 'camera=(), microphone=(), geolocation=(self), payment=(), usb=(), interest-cohort=()',
  },
  // Cross-origin isolation hardening.
  { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
  { key: 'Cross-Origin-Resource-Policy', value: 'same-origin' },
  { key: 'X-DNS-Prefetch-Control', value: 'off' },
  { key: 'X-Permitted-Cross-Domain-Policies', value: 'none' },
];

/**
 * Browser caching policy.
 *
 * What is cached, and for how long:
 *  - `/_next/static/*` — content-hashed build output. Next itself sends
 *    `public, max-age=31536000, immutable`, and overrides anything set here.
 *  - `/files/<id>` — a public upload never changes (a new upload gets a new id), so its
 *    route sends `immutable`; a private one (a CV) sends `private, no-store`.
 *  - `/images/*` from `public/` — below. The names are not content-hashed, so the TTL is
 *    a day rather than a year: a replaced logo shows within a day, while the stale copy
 *    is still served instantly as the new one loads.
 *
 * What is never cached:
 *  - Page HTML. Every page carries a per-request CSP nonce, and the site header shows who
 *    is signed in, so no page is the same for two requests. Next marks dynamic pages
 *    `private, no-store`, but only when nothing else has set `Cache-Control`
 *    (`send-payload.js`), so a header added here for `/:path*` would quietly make every
 *    page cacheable. `npm test` stops that.
 *  - The pages in `SENSITIVE_PAGES`: they are stated explicitly instead of trusting that
 *    default, because they show personal data or carry one-time tokens in the URL.
 *    `no-store` also keeps them out of the back/forward cache, so pressing Back after
 *    signing out on a shared computer does not show the account again.
 *  - `/api/*`, which is per-user. `defineRoute` sends the same header on every response.
 */
export const NO_STORE = 'private, no-store, no-cache, max-age=0, must-revalidate';

export const SENSITIVE_PAGES = [
  '/account',
  '/account/:path*',
  '/admin',
  '/admin/:path*',
  '/sign-in',
  '/sign-up',
  '/forgot-password',
  '/reset-password',
  '/verify-email',
  '/unsubscribe',
] as const;

const PUBLIC_IMAGE_CACHE = 'public, max-age=86400, stale-while-revalidate=604800';

/**
 * Our Cloudinary cloud name, from `cloudinary://<key>:<secret>@<cloud>`. Only the name is
 * read. Inlined rather than imported from `src/lib/cloudinary-url.ts` because this file
 * is loaded as ESM before the app's module resolution exists.
 */
function cloudinaryCloudName(): string | null {
  try {
    const url = new URL(process.env.CLOUDINARY_URL?.trim() ?? '');
    return url.protocol === 'cloudinary:' && /^[A-Za-z0-9_-]{1,64}$/.test(url.hostname) ? url.hostname : null;
  } catch {
    return null;
  }
}

const cloudinaryCloud = cloudinaryCloudName();

const nextConfig: NextConfig = {
  /**
   * `next build` and `next dev` share `.next` by default, so a verification build run
   * while the dev server is up wipes the manifests it is serving and the running app
   * loses its stylesheet. `npm run build:check` sets this to build somewhere else.
   */
  distDir: process.env.NEXT_DIST_DIR ?? '.next',

  reactStrictMode: true,
  poweredByHeader: false,

  // Loaded from node_modules at runtime rather than bundled. The AWS SDK is large and rarely
  // used; PGlite locates its WebAssembly beside itself, and only runs in demo mode.
  serverExternalPackages: ['@electric-sql/pglite', '@aws-sdk/client-sesv2'],

  // Fail the production build on type or lint errors — never ship a broken contract.
  typescript: { ignoreBuildErrors: false },
  eslint: { ignoreDuringBuilds: false },

  experimental: {
    // Server Actions are same-origin only; add deploy domains via env at rollout time.
    serverActions: {
      bodySizeLimit: '2mb',
    },
  },

  images: {
    formats: ['image/avif', 'image/webp'],
    // Every `quality` value used anywhere in the app must be declared here; Next 16
    // rejects undeclared ones rather than silently re-encoding at the default.
    qualities: [75, 82],
    // Allow-list remote image hosts explicitly; never use a wildcard.
    remotePatterns: [
      { protocol: 'https', hostname: 'images.unsplash.com' },
      // Scoped to our own cloud. Allowing all of res.cloudinary.com would let anyone run
      // any Cloudinary-hosted image through this deployment's optimiser, on our bill.
      ...(cloudinaryCloud
        ? [{ protocol: 'https' as const, hostname: 'res.cloudinary.com', pathname: `/${cloudinaryCloud}/**` }]
        : []),
    ],
  },

  async redirects() {
    // Earlier addresses of the account area (ADR D2).
    return [
      { source: '/dashboard', destination: '/account', permanent: false },
      { source: '/watchlist', destination: '/account/saved-properties', permanent: false },
    ];
  },

  async headers() {
    return [
      // Never add Cache-Control to this rule: see the caching policy above.
      { source: '/:path*', headers: securityHeaders },
      // API responses are per-user: never cached, by the browser or a shared cache.
      { source: '/api/:path*', headers: [{ key: 'Cache-Control', value: NO_STORE }] },
      ...SENSITIVE_PAGES.map((source) => ({ source, headers: [{ key: 'Cache-Control', value: NO_STORE }] })),
      { source: '/images/:path*', headers: [{ key: 'Cache-Control', value: PUBLIC_IMAGE_CACHE }] },
      // Google's sign-in popup reports back to the page that opened it, which a strict
      // `same-origin` opener policy forbids. Relaxed only where the popup is used (Firebase
      // documents `same-origin-allow-popups` for this); every other page keeps the default.
      ...['/sign-in', '/sign-up'].map((source) => ({
        source,
        headers: [{ key: 'Cross-Origin-Opener-Policy', value: 'same-origin-allow-popups' }],
      })),
      // Checked on every visit, so a change to the service worker reaches browsers at once.
      { source: '/sw.js', headers: [{ key: 'Cache-Control', value: 'no-cache' }] },
      // Shown inside other sites' pages — webmail, and the notification centre — so they may
      // be loaded cross-origin, unlike everything else (`Cross-Origin-Resource-Policy` above).
      {
        source: '/brand/:path*',
        headers: [
          { key: 'Cache-Control', value: PUBLIC_IMAGE_CACHE },
          { key: 'Cross-Origin-Resource-Policy', value: 'cross-origin' },
        ],
      },
      // Uploaded pictures in broadcast emails. A path of their own, which serves public images
      // only, so `/files/*` — where CVs live — never loosens.
      { source: '/email-images/:path*', headers: [{ key: 'Cross-Origin-Resource-Policy', value: 'cross-origin' }] },
    ];
  },
};

export default nextConfig;
