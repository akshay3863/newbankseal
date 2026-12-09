# Performance baseline

Load time, request count and transferred bytes for the five screens a visitor passes through:
home, explore (search results), a listing, a bank page and sign in. The numbers are in
[`baseline.md`](baseline.md), and [`baseline.json`](baseline.json) is the same data, read by `--compare`.

Recorded 9 December 2026 against commit `de7c9b0`, before the browser-caching change to
`next.config.ts`. That change should show up mainly in the repeat-visit column.

## Measuring

```bash
npm run perf                                                # build, serve on :3002, measure, print
npm run perf -- --compare docs/performance/baseline.json    # the same, with the change against this baseline
npm run perf -- --no-build                                  # reuse the last .next-perf build
npm run perf -- --url https://<preview-deployment>          # a running deployment instead
npm run perf -- --out docs/performance/baseline.json        # record a new baseline (.json and .md)
```

`scripts/perf-baseline.mjs` measures a production build (`next build --no-lint`, `next start`), never
the dev server, whose bundles are unminified and carry HMR. That build reads the database in `.env.local`,
which is safe here: every screen measured is public and signed out, and loading a page writes nothing.
The demo database cannot be used, because it is installed only in development, on purpose.

Each screen is loaded 5 times per profile in a fresh browser context (a first visit, empty cache) and
once more in the same context (a repeat visit). The results are medians. The profiles are Lighthouse's:

| Profile | Viewport | Network | CPU |
|---|---|---|---|
| desktop | 1280 × 720 | 40 ms RTT, 10 Mbps | 1× |
| mobile | Pixel 5 | 150 ms RTT, 1.6 Mbps down ("slow 4G") | 4× slower |

**Transferred** is bytes on the wire: compressed bodies plus headers. **Requests** counts only requests
that went to the network. On a repeat visit, responses served from the browser cache are counted
separately, as cache hits.

## How far to trust it

- **Requests and bytes are reliable.** Two runs differed by at most 10 KB per screen, and the
  request counts by at most one. A change in either one is real.
- **Mobile timings vary by about ±30% between runs on the same machine.** Chrome slows the CPU
  relative to the host's, so a busy laptop shows up as a slow phone. In the two recorded runs, mobile
  LCP was 2.33 s and 3.30 s on home, and 3.41 s and 2.52 s on the listing. Compare timings only from
  the same machine with nothing else running, and treat a difference under a third as noise.
- **TTFB is the dev machine talking to Neon**, not Vercel's edge, so it says little about production.
  For that, measure a deployment with `--url`.

## What the baseline shows

1. **Home is the heaviest page:** 656 KB and 49 requests on desktop (541 KB and 24 requests on mobile,
   where fewer images fall in the viewport). It loads 19 images (137 KB), 18 scripts (275 KB), and
   108 KB of compressed HTML, about twice the HTML of any other screen.
2. **On mobile, LCP is at or over the 2.5 s "good" threshold** on home (2.3–3.3 s) and listing detail
   (2.5–3.4 s). Explore, bank and sign in came in at 1.3–2.6 s.
3. **Fonts cost 104–143 KB on every first visit**, in 3–4 files. That is as much as all the images
   on any screen but home. Listing and bank pages load a fourth face.
4. **Sign in ships more JavaScript than any other screen**: 222 KB in 18 chunks, for one form. This
   is the clearest bundle-splitting candidate.
5. **Static assets cache well.** A repeat visit makes 2–10 network requests. Its 27–113 KB is almost
   all page HTML, which is never cached (`private, no-store`, required by the per-request CSP nonce),
   plus the router's prefetches. Making the HTML smaller is the main lever for repeat visits.
6. **Layout shift is effectively zero** everywhere (CLS ≤ 0.001).
7. **Desktop pages make 3–9 `fetch` requests after load.** These are Next prefetching the links in
   view. They are small (3–9 KB) but count towards requests.
