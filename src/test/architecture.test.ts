import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { siteConfig } from '@/lib/site-config';
import nextConfig from '../../next.config';

/**
 * Architecture guards for the CLAUDE.md non-negotiables that a type checker cannot see.
 *
 * Each rule exists because breaking it fails silently: a hand-written route handler
 * quietly drops CSRF and rate limiting, an admin route without a permission is open,
 * and a server module without `server-only` can be bundled for the browser.
 */

const SRC = fileURLToPath(new URL('..', import.meta.url));
const METHODS = 'GET|HEAD|OPTIONS|POST|PUT|PATCH|DELETE';

function filesUnder(dir: string, predicate: (path: string) => boolean = () => true): string[] {
  const root = join(SRC, dir);
  if (!existsSync(root)) return [];
  return (readdirSync(root, { recursive: true }) as string[])
    .map((path) => `${dir}/${path.replaceAll('\\', '/')}`)
    .filter(predicate);
}

const source = (path: string) => readFileSync(join(SRC, path), 'utf8');
const isRoute = (path: string) => path.endsWith('/route.ts');

describe('API routes', () => {
  const routes = filesUnder('app/api', isRoute);

  it('exist (guards against this test silently matching nothing)', () => {
    expect(routes.length).toBeGreaterThan(0);
  });

  it('are all built with defineRoute', () => {
    const violations = routes.filter((path) => {
      const code = source(path);
      const handwritten = new RegExp(`export\\s+(async\\s+)?function\\s+(${METHODS})\\b`).test(code);
      const exportsOtherwise = [...code.matchAll(new RegExp(`export\\s+const\\s+(${METHODS})\\s*=\\s*([^\\s(]+)`, 'g'))].some(
        (match) => match[2] !== 'defineRoute',
      );
      return handwritten || exportsOtherwise;
    });
    expect(violations).toEqual([]);
  });

  it('under /api/admin all declare a permission', () => {
    const open = filesUnder('app/api/admin', isRoute).filter((path) => !/\bpermission\s*:/.test(source(path)));
    expect(open).toEqual([]);
  });

  it('use machine access exactly when they live under /api/internal or /api/webhooks', () => {
    const machineAccess = /kind:\s*'(cron|webhook)'/;
    const isMachinePath = (path: string) => /^app\/api\/(internal|webhooks)\//.test(path);

    const unauthenticatedMachineRoutes = routes.filter((path) => isMachinePath(path) && !machineAccess.test(source(path)));
    const misplacedMachineRoutes = routes.filter((path) => !isMachinePath(path) && machineAccess.test(source(path)));

    expect(unauthenticatedMachineRoutes).toEqual([]);
    // Middleware admits Origin-less requests only on the machine paths.
    expect(misplacedMachineRoutes).toEqual([]);
  });
});

describe('server modules', () => {
  /**
   * Imported by edge middleware as well as the Node runtime. They hold no secrets and
   * no I/O, and `server-only` resolution in the middleware bundle is not guaranteed.
   */
  const EDGE_SHARED = new Set(['server/security/crypto.ts', 'server/security/csrf.ts']);

  it("all start with import 'server-only'", () => {
    const unmarked = filesUnder('server', (path) => path.endsWith('.ts') && !path.endsWith('.test.ts'))
      .filter((path) => !EDGE_SHARED.has(path))
      .filter((path) => !source(path).split('\n').slice(0, 5).some((line) => line.trim() === "import 'server-only';"));
    expect(unmarked).toEqual([]);
  });
});

describe('protected pages', () => {
  // The layout is not enough: Next does not re-run it when moving between its pages.
  const unguarded = (dir: string, guard: RegExp) =>
    filesUnder(dir, (path) => path.endsWith('/page.tsx')).filter((path) => !guard.test(source(path)));

  it('under /admin all require a permission', () => {
    expect(unguarded('app/admin', /\bawait requirePagePermission\(/)).toEqual([]);
  });

  it('in the signed-in area all require a session', () => {
    expect(unguarded('app/(app)', /\bawait (requireSessionOrRedirect|requirePagePermission)\(/)).toEqual([]);
  });
});

describe('forms', () => {
  it('that are submitted by script never fall back to GET', () => {
    // Pressed before the page's script has loaded, a form submits by itself. The default
    // method would put its fields — a password, say — in the URL and the server's logs.
    const leaky = ['app', 'components', 'features']
      .flatMap((dir) => filesUnder(dir, (path) => path.endsWith('.tsx')))
      .filter((path) => [...source(path).matchAll(/<form\b[^>]*onSubmit=/g)].some((match) => !match[0].includes('method="post"')));
    expect(leaky).toEqual([]);
  });
});

describe('auth pages', () => {
  it('all render without the site header and footer', () => {
    // The (auth) layout fills the viewport. A page missing from the list would render
    // it under the sticky header and push the form below the fold.
    const routes = filesUnder('app/(auth)', (path) => path.endsWith('/page.tsx')).map((path) =>
      path.replace(/^app/, '').replace(/\/\([^/]+\)/g, '').replace(/\/page\.tsx$/, ''),
    );
    const isChromeless = (route: string) =>
      siteConfig.chromelessPaths.some((path) => route === path || route.startsWith(`${path}/`));

    expect(routes.length).toBeGreaterThan(0);
    expect(routes.filter((route) => !isChromeless(route))).toEqual([]);
  });
});

describe('browser caching', () => {
  type HeaderRule = { source: string; headers: { key: string; value: string }[] };
  const cacheControl = (rule: HeaderRule) => rule.headers.find((header) => header.key.toLowerCase() === 'cache-control')?.value;

  // Only the two pattern shapes the config uses: `/a/b` and `/a/:path*`.
  const matches = (source: string, url: string) =>
    source.endsWith('/:path*') ? url.startsWith(`${source.slice(0, -'/:path*'.length)}/`) : url === source;

  it('never caches pages that show personal data or carry a token', async () => {
    const rules = ((await nextConfig.headers?.()) ?? []) as HeaderRule[];
    const noStore = rules.filter((rule) => cacheControl(rule)?.includes('no-store')).map((rule) => rule.source);

    // Derived from the files, so a new page in one of these areas cannot be left out.
    const urls = ['app/(app)', 'app/(auth)', 'app/admin', 'app/unsubscribe']
      .flatMap((dir) => filesUnder(dir, (path) => path.endsWith('/page.tsx')))
      .map((path) => path.replace(/^app/, '').replace(/\/\([^/]+\)/g, '').replace(/\/page\.tsx$/, '').replace(/\[[^\]]+\]/g, 'x'));

    expect(urls.length).toBeGreaterThan(0);
    expect(urls.filter((url) => !noStore.some((source) => matches(source, url)))).toEqual([]);
    expect(noStore).toContain('/api/:path*');
  });

  it('leaves page HTML to Next, which marks it no-store', async () => {
    // Next writes its own no-store only when nothing has set Cache-Control first. A
    // value on the catch-all rule would make every page, nonce and signed-in header
    // included, cacheable.
    const rules = ((await nextConfig.headers?.()) ?? []) as HeaderRule[];
    expect(rules.filter((rule) => rule.source === '/:path*' && cacheControl(rule))).toEqual([]);
  });

  it('sends a private file as no-store', () => {
    expect(source('app/files/[id]/route.ts')).toMatch(/isPrivate \? 'private, no-store'/);
  });
});
