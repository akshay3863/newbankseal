/**
 * `npm run perf` - load time, request count and transferred bytes for the key public screens.
 *
 * Measures a production build, never the dev server: `next dev` ships unminified bundles,
 * an HMR socket and the error overlay, so its numbers say nothing about what visitors get.
 * By default this builds into `.next-perf` (beside `.next` and `.next-demo`, so it can run
 * while either dev server is up), starts it on port 3002 and stops it afterwards.
 *
 * The production build reads the database named in `.env.local`. That is safe because every
 * screen measured here is public and signed out, and loading a page writes nothing. The demo
 * database cannot stand in: `src/instrumentation.ts` only installs it in development, on
 * purpose, so a production server can never come up with known demo passwords.
 *
 *   npm run perf                              build, serve, measure, print
 *   npm run perf -- --no-build                reuse the last `.next-perf` build
 *   npm run perf -- --url https://preview...  measure a running deployment instead
 *   npm run perf -- --out docs/performance/baseline.json   also write .json and .md
 *   npm run perf -- --compare docs/performance/baseline.json  show change against a baseline
 *   npm run perf -- --runs 3 --profile mobile
 *
 * Each screen is loaded `--runs` times per profile in a fresh browser context (empty
 * cache: a first visit), and once more in the same context (a repeat visit, which shows
 * what caching saves). Medians are reported, since one slow run is noise, not a regression.
 *
 * Network and CPU throttling use Lighthouse's own presets so these numbers line up with a
 * PageSpeed Insights report. Chrome applies the latency per request rather than per packet,
 * so absolute times are an approximation; compare runs with each other, not with the field.
 */
import { spawn, execSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname } from 'node:path';
import { chromium, devices } from '@playwright/test';

const args = parseArgs(process.argv.slice(2));
const RUNS = Number(args.runs ?? 5);
const PORT = 3002;

/** Lighthouse's presets (lighthouse-core/config/constants.js), in Chrome DevTools Protocol units. */
const kbps = (value) => Math.round((value * 1024) / 8);
const PROFILES = {
  desktop: {
    device: devices['Desktop Chrome'],
    network: { latency: 40, downloadThroughput: kbps(10_240), uploadThroughput: kbps(10_240) },
    cpu: 1,
  },
  mobile: {
    // "Slow 4G" and a mid-range phone: what most visitors in India arrive with.
    device: devices['Pixel 5'],
    network: { latency: 150, downloadThroughput: kbps(1_638.4), uploadThroughput: kbps(675) },
    cpu: 4,
  },
};

/**
 * The visitor's path through the site: land, search, open a listing, check the bank, sign
 * in. Listing and bank addresses are looked up from the site rather than fixed, so the
 * script works against any database.
 */
async function screens(baseUrl) {
  const firstLink = async (path, pattern) => {
    const html = await (await fetch(new URL(path, baseUrl))).text();
    const match = html.match(pattern);
    if (!match) throw new Error(`No link matching ${pattern} on ${path}`);
    return match[1];
  };
  return [
    { name: 'Home', path: '/' },
    { name: 'Explore (search results)', path: '/explore' },
    { name: 'Listing detail', path: await firstLink('/explore', /href="(\/listings\/[^"?#]+)"/) },
    { name: 'Bank page', path: await firstLink('/banks', /href="(\/banks\/[^"?#/]+)"/) },
    { name: 'Sign in', path: '/sign-in' },
  ];
}

async function main() {
  let server;
  let baseUrl = args.url;
  if (!baseUrl) {
    baseUrl = `http://localhost:${PORT}`;
    server = await serveProductionBuild(baseUrl, args['no-build'] !== true);
  }

  try {
    const list = await screens(baseUrl);
    const profileNames = args.profile && args.profile !== 'all' ? [args.profile] : Object.keys(PROFILES);
    const browser = await chromium.launch(process.env.CI ? {} : { channel: 'chrome' });
    const results = [];

    for (const profileName of profileNames) {
      const profile = PROFILES[profileName];
      if (!profile) throw new Error(`Unknown profile "${profileName}"`);
      for (const screen of list) {
        const url = new URL(screen.path, baseUrl).href;
        // Discarded: the first request after a start fills the server's data cache.
        await measure(browser, profile, url);
        const cold = [];
        const warm = [];
        for (let run = 0; run < RUNS; run += 1) {
          const result = await measure(browser, profile, url);
          cold.push(result.cold);
          warm.push(result.warm);
        }
        const row = { screen: screen.name, path: screen.path, profile: profileName, cold: median(cold), warm: median(warm) };
        results.push(row);
        console.log(`  ${profileName.padEnd(7)} ${screen.name.padEnd(26)} LCP ${ms(row.cold.lcp).padStart(7)}  ${String(row.cold.requests).padStart(3)} req  ${kb(row.cold.bytes).padStart(9)}`);
      }
    }

    const report = {
      meta: {
        measuredAt: new Date().toISOString(),
        target: args.url ? baseUrl : 'local production build (next start)',
        commit: gitCommit(),
        runs: RUNS,
        browser: `Chrome ${browser.version()}`,
        profiles: Object.fromEntries(profileNames.map((name) => [name, { network: PROFILES[name].network, cpuSlowdown: PROFILES[name].cpu }])),
      },
      results,
    };
    await browser.close();

    const baseline = args.compare ? JSON.parse(readFileSync(args.compare, 'utf8')) : null;
    const markdown = toMarkdown(report, baseline);
    console.log(`\n${markdown}`);
    if (args.out) {
      mkdirSync(dirname(args.out), { recursive: true });
      writeFileSync(args.out, `${JSON.stringify(report, null, 2)}\n`);
      writeFileSync(args.out.replace(/\.json$/, '') + '.md', markdown);
      console.log(`Wrote ${args.out}`);
    }
  } finally {
    server?.kill();
  }
}

/** One cold load in a fresh context, then a repeat visit in the same one. */
async function measure(browser, profile, url) {
  const context = await browser.newContext({ ...profile.device });
  await context.addInitScript(() => {
    // Recorded as they happen: LCP and CLS have no entry to read back after the fact.
    const perf = { lcp: 0, cls: 0 };
    Object.defineProperty(window, '__perf', { value: perf });
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) perf.lcp = entry.startTime;
    }).observe({ type: 'largest-contentful-paint', buffered: true });
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) if (!entry.hadRecentInput) perf.cls += entry.value;
    }).observe({ type: 'layout-shift', buffered: true });
  });
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  await cdp.send('Network.enable');
  await cdp.send('Network.emulateNetworkConditions', { offline: false, ...profile.network });
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: profile.cpu });

  // encodedDataLength is what crossed the wire: compressed body plus headers. A response
  // served from the browser cache is counted apart as a cache hit, not as a request: on a
  // repeat visit "requests" is then what still goes to the network, which is the point.
  // A 304 does go to the network, so it stays a request.
  let requests = new Map();
  cdp.on('Network.requestWillBeSent', (event) => {
    if (/^(data|blob):/.test(event.request.url)) return;
    requests.set(event.requestId, { type: event.type ?? 'Other', bytes: 0, cached: false });
  });
  cdp.on('Network.requestServedFromCache', (event) => {
    const request = requests.get(event.requestId);
    if (request) request.cached = true;
  });
  cdp.on('Network.responseReceived', (event) => {
    const request = requests.get(event.requestId);
    if (!request) return;
    request.type = event.type ?? request.type;
    if (event.response.fromDiskCache || event.response.fromPrefetchCache || event.response.fromServiceWorker) request.cached = true;
  });
  cdp.on('Network.loadingFinished', (event) => {
    const request = requests.get(event.requestId);
    if (request) request.bytes = event.encodedDataLength;
  });

  const load = async () => {
    requests = new Map();
    await page.goto(url, { waitUntil: 'load', timeout: 120_000 });
    // Lazy images, prefetches and client fetches arrive after `load`; a visitor still pays for them.
    await page.waitForLoadState('networkidle', { timeout: 60_000 }).catch(() => {});
    const timing = await page.evaluate(() => {
      const [nav] = performance.getEntriesByType('navigation');
      const fcp = performance.getEntriesByName('first-contentful-paint')[0];
      const lastResponse = Math.max(nav.loadEventEnd, ...performance.getEntriesByType('resource').map((entry) => entry.responseEnd));
      return {
        ttfb: nav.responseStart,
        fcp: fcp ? fcp.startTime : 0,
        lcp: window.__perf.lcp,
        cls: window.__perf.cls,
        domContentLoaded: nav.domContentLoadedEventEnd,
        load: nav.loadEventEnd,
        fullyLoaded: lastResponse,
      };
    });
    const byType = {};
    let bytes = 0;
    let network = 0;
    let cacheHits = 0;
    for (const request of requests.values()) {
      if (request.cached) {
        cacheHits += 1;
        continue;
      }
      const type = request.type.toLowerCase();
      byType[type] ??= { requests: 0, bytes: 0 };
      byType[type].requests += 1;
      byType[type].bytes += request.bytes;
      bytes += request.bytes;
      network += 1;
    }
    return { ...timing, requests: network, cacheHits, bytes, byType };
  };

  const cold = await load();
  // A link followed, not a reload: a reload makes Chrome revalidate everything it holds.
  await page.goto('about:blank');
  const warm = await load();
  await context.close();
  return { cold, warm };
}

/** Median of each numeric field; per-type counts are medians of their own. */
function median(samples) {
  const mid = (values) => {
    const sorted = [...values].sort((a, b) => a - b);
    const half = Math.floor(sorted.length / 2);
    return sorted.length % 2 ? sorted[half] : (sorted[half - 1] + sorted[half]) / 2;
  };
  const result = {};
  for (const key of Object.keys(samples[0])) {
    if (key === 'byType') continue;
    result[key] = key === 'cls' ? Number(mid(samples.map((s) => s[key])).toFixed(3)) : Math.round(mid(samples.map((s) => s[key])));
  }
  const types = new Set(samples.flatMap((s) => Object.keys(s.byType)));
  result.byType = {};
  for (const type of [...types].sort()) {
    result.byType[type] = {
      requests: Math.round(mid(samples.map((s) => s.byType[type]?.requests ?? 0))),
      bytes: Math.round(mid(samples.map((s) => s.byType[type]?.bytes ?? 0))),
    };
  }
  return result;
}

function toMarkdown(report, baseline) {
  const lines = [];
  const prior = (row) => baseline?.results.find((r) => r.path === row.path && r.profile === row.profile) ?? baseline?.results.find((r) => r.screen === row.screen && r.profile === row.profile);
  const delta = (now, before) => {
    if (before === undefined || before === 0) return '';
    const change = ((now - before) / before) * 100;
    return Math.abs(change) < 1 ? ' (=)' : ` (${change > 0 ? '+' : ''}${change.toFixed(0)}%)`;
  };
  const { meta } = report;
  lines.push(`Measured ${meta.measuredAt} on ${meta.target}, commit ${meta.commit}, ${meta.browser}, median of ${meta.runs} runs.`);
  if (baseline) lines.push(`Change against the baseline of ${baseline.meta.measuredAt} (commit ${baseline.meta.commit}) in brackets.`);

  for (const profile of [...new Set(report.results.map((r) => r.profile))]) {
    const settings = meta.profiles[profile];
    lines.push('', `### ${profile} (${settings.network.latency} ms RTT, ${Math.round((settings.network.downloadThroughput * 8) / 1024)} Kbps down, CPU ${settings.cpuSlowdown}x)`, '');
    lines.push('| Screen | TTFB | FCP | LCP | CLS | Load | Fully loaded | Requests | Transferred | JS | Repeat visit: requests / transferred / cache hits |');
    lines.push('|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|');
    for (const row of report.results.filter((r) => r.profile === profile)) {
      const before = prior(row)?.cold;
      const c = row.cold;
      lines.push(
        `| ${row.screen} \`${row.path}\` | ${ms(c.ttfb)}${delta(c.ttfb, before?.ttfb)} | ${ms(c.fcp)}${delta(c.fcp, before?.fcp)} | ${ms(c.lcp)}${delta(c.lcp, before?.lcp)} | ${c.cls} | ${ms(c.load)}${delta(c.load, before?.load)} | ${ms(c.fullyLoaded)} | ${c.requests}${delta(c.requests, before?.requests)} | ${kb(c.bytes)}${delta(c.bytes, before?.bytes)} | ${kb(c.byType.script?.bytes ?? 0)}${delta(c.byType.script?.bytes ?? 0, before?.byType.script?.bytes)} | ${row.warm.requests} / ${kb(row.warm.bytes)} / ${row.warm.cacheHits} |`,
      );
    }
  }

  lines.push('', '### Transferred by type, first visit, desktop', '');
  const types = [...new Set(report.results.flatMap((r) => Object.keys(r.cold.byType)))].sort();
  lines.push(`| Screen | ${types.join(' | ')} |`, `|---|${types.map(() => '---:').join('|')}|`);
  const sample = report.results.filter((r) => r.profile === 'desktop').length ? 'desktop' : report.results[0]?.profile;
  for (const row of report.results.filter((r) => r.profile === sample)) {
    lines.push(`| ${row.screen} | ${types.map((t) => (row.cold.byType[t] ? `${row.cold.byType[t].requests} / ${kb(row.cold.byType[t].bytes)}` : '-')).join(' | ')} |`);
  }
  return `${lines.join('\n')}\n`;
}

async function serveProductionBuild(baseUrl, build) {
  // Next's own entry point run by this Node, as in `scripts/dev-demo.mjs`: `npx` on Windows
  // is a .cmd file that `spawn` cannot start without a shell.
  const nextBin = createRequire(import.meta.url).resolve('next/dist/bin/next');
  const env = {
    ...process.env,
    // `.env.local` sets development; the process environment wins over it.
    NODE_ENV: 'production',
    NEXT_DIST_DIR: '.next-perf',
    APP_URL: baseUrl,
    NEXT_PUBLIC_APP_URL: baseUrl,
    NEXT_TELEMETRY_DISABLED: '1',
  };
  const run = (command) =>
    new Promise((resolve, reject) => {
      spawn(process.execPath, [nextBin, ...command], { stdio: 'inherit', env }).on('exit', (code) =>
        code === 0 ? resolve() : reject(new Error(`next ${command[0]} exited with ${code}`)),
      );
    });

  // Type errors still fail the build; lint does not change the output, and `npm run lint`
  // and `npm run build` already gate on it, so an unused import does not block a measurement.
  if (build) await run(['build', '--no-lint']);
  const server = spawn(process.execPath, [nextBin, 'start', '-p', String(PORT)], { stdio: ['ignore', 'ignore', 'inherit'], env });
  const deadline = Date.now() + 60_000;
  while (Date.now() < deadline) {
    try {
      if ((await fetch(new URL('/api/banks', baseUrl))).ok) return server;
    } catch {
      // Not listening yet.
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  server.kill();
  throw new Error(`The production server did not answer on ${baseUrl}`);
}

function gitCommit() {
  try {
    const sha = execSync('git rev-parse --short HEAD', { encoding: 'utf8' }).trim();
    // Untracked files are left out: this script itself is one until it is committed.
    const dirty = execSync('git status --porcelain --untracked-files=no', { encoding: 'utf8' }).trim() ? '+changes' : '';
    return sha + dirty;
  } catch {
    return 'unknown';
  }
}

function parseArgs(list) {
  const parsed = {};
  for (let i = 0; i < list.length; i += 1) {
    const key = list[i].replace(/^--/, '');
    const next = list[i + 1];
    if (next === undefined || next.startsWith('--')) parsed[key] = true;
    else {
      parsed[key] = next;
      i += 1;
    }
  }
  return parsed;
}

function ms(value) {
  return value >= 1000 ? `${(value / 1000).toFixed(2)} s` : `${value} ms`;
}

function kb(bytes) {
  return bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(2)} MB` : `${(bytes / 1024).toFixed(1)} KB`;
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
