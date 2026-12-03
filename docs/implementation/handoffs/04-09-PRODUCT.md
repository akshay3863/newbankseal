# Handoff — 04 to 09

Built on `main` on 2026-12-03, on top of 02 and 03. **No migration was needed.**

## What was built

| Workstream | Pages | Main code |
|---|---|---|
| 04 Admin | `/admin/**` | `src/features/admin`, `src/server/services/admin`, `src/server/media/cloudinary.ts` |
| 05 User account | `/account/**` | `src/features/account`, `src/components/listing/saved-listings.tsx` |
| 06 Notifications | `/unsubscribe`, `/admin/notifications` | `src/server/jobs/notifications.ts`, `src/server/email` |
| 07 SEO | `/banks`, `/cities`, `/blog`, `/sitemap.xml` | `src/lib/seo`, `src/features/explore/components/inventory-page.tsx` |
| 08 Public pages | `/`, `/explore`, `/listings/[slug]` | live counts, working Save and Share, price and status filters, bank notice |
| 09 QA | | `e2e/`, `.github/workflows/ci.yml`, `docs/deployment/README.md` |

## Changes to earlier decisions

- **Dummy data is one thing now.** `npm run dev:demo` runs the real queries on an in-memory database with 200
  sample listings. The separate "no database" fallback pages were deleted.
- **Counts are live.** The stored `listing_count` columns are no longer read.
- **Cancelling an auction** is `POST …/auctions/[auctionId]/cancel`, not a variant of `PATCH`.
- **An old listing address** answers 308, which search engines treat like a 301.
- **Media cleanup** is part of one daily `cleanup` job, with expired sessions.
- **Dependencies:** `@aws-sdk/client-sesv2` and `@playwright/test` added, `ws` removed, `zod` 4, Node 22 minimum.

## Tests

- `npm test`: 199 tests, in-process, nothing external.
- `npm run test:e2e`: nine browser journeys against the demo site, which it starts itself. One follows every internal
  link.

## Not tested for real

These need accounts we did not use. Their logic is tested against stand-ins.

- Sending through SES, and its bounce webhook.
- Uploading an image to Cloudinary.
- The daily jobs running on Vercel.

## Left to do

- The launch list in `docs/deployment/README.md`.
- The next migration should drop the old auction columns on `listings` and the `listing_count` columns, and add
  `sessions.persistent`.
- Signing up with a registered address is refused, which reveals that it is registered. Fixing that means confirming
  the email before the first sign-in.
- Not built, all optional in the docs: CSV import, bulk publish, in-app notifications.

## Blog and jobs (added 2026-12-03)

- Admins write articles and jobs in `/admin/articles` and `/admin/jobs`, and answer applicants in `/admin/applications`.
- People apply at `/careers/<job>` and follow their applications in `/account/applications`. One application per job.
- A job with applications cannot be deleted, only unpublished.
- Applicants are not emailed when their status changes.
- Migration 0005 and the dummy data were applied to production on 2026-12-03.

## About, contact and case studies (added 2026-12-03)

- Case studies are articles with `kind = 'case_study'`, written in `/admin/articles`.
- The contact form saves to `enquiries` with no listing. Admins read it in `/admin/messages`.
- Migration 0006 was applied to production on 2026-12-03, with two example case studies.
