# Handoff — 02 Data/API

Merged to `main` at `75c6527` on 2026-12-03 (PR #1, fast-forward), three commits on top of `3dc21b0`:

- `b636b93` auctions table and reads
- `09e5e6d` public and `/api/me` APIs
- `0dc95a5` admin write service

Continued on `main` afterwards:

- `5877e1e` admin services for banks, cities, users and listing images, and the counter refresh

Migration 0004 was applied to the `production` Neon branch on 2026-12-03, at the owner's request. It was
rehearsed there first in a rolled-back transaction. All 32 listings kept their status and got one auction
each. They have no notice links yet, because the old columns held none.

## 1. Summary and changed files

**Schema and migration** (`src/db/schema/**`, `src/db/migrations/0004_data_api_auctions_accounts.sql`)
- `auctions`: one row per auction event (ADR D8). Only `cancelled_at` is stored; UPCOMING, LIVE and ENDED
  are derived when read.
- `listing_slug_redirects`: old slugs that answer with a 301 (D4).
- `saved_searches` and `notification_preferences`. Every alert defaults to off (D17).
- `notification_deliveries` with a unique idempotency key, and `email_suppressions`, for 06.
- `listing_images` gains `cloudinary_public_id` (unique), `width`, `height` and `created_at` (D15).
- `listing_status` is collapsed to `draft | published | closed | cancelled` using the D7 mapping.
- The listing's own auction columns become nullable and `@deprecated`. Step 4 of D8 (dropping them) is
  deliberately left for a later migration.
- 0004 is generated, then hand-edited in three marked blocks:
  1. backfill one auction per listing;
  2. remap status values before the type swap;
  3. restore the column default.

  drizzle-kit's unedited output fails on real data (`DROP TYPE` while the column default still depends
  on it).

**Reads** (`src/server/repositories/**`, `src/server/services/*`)
- `auction-sql.ts` is the SQL twin of `deriveAuctionStatus` / `selectDisplayAuction`, joined laterally,
  so filtering, sorting and paging happen in the database.
- `listing-repository.ts`:
  - `publicScope()` is exported and composed by every public read;
  - browse defaults to upcoming and live auctions;
  - adds the full `ListingFilters` (state, bank, possession, reserve range, auction status);
  - detail carries `auction` and `auctionHistory`;
  - cards carry `auctionStatus`.
- `account-repository.ts` / `account-service.ts`: saved listings, saved searches and alert
  preferences, all scoped by owner in the same statement as the row id.
- `catalog-service.ts`: `getBanks()`, and `getLocations()` (live counts under `publicScope()`).
- The seed now uses `DEMO-` references, example.com notice links and demo descriptions (ADR §6).
  It creates one auction event per listing.

**Admin write side** (`src/server/services/admin/listing-admin-service.ts`, `src/domain/admin/listing.ts`,
`src/lib/validation/admin-listing.ts`, `src/server/repositories/admin-listing-repository.ts`,
`src/db/transaction.ts`)
- `withTransaction`: interactive transactions over a per-call Neon WebSocket pool. The HTTP driver
  cannot hold a transaction across statements.
- Service functions, each checking its own permission:
  - `listAdminListings`, `getAdminListing`, `getAdminListingStats`;
  - `createListingDraft`, `updateListing`, `changeListingStatus`, `deleteListing`;
  - `addAuctionEvent`, `updateAuctionEvent`, `cancelAuctionEvent`.

**Rest of the admin side** (`5877e1e`, all in `src/server/services/admin/`)
- `catalog-admin-service.ts`:
  - `listAdminBanks`, `createBank`, `updateBank` (`bank:manage`);
  - `listAdminCities`, `createCity`, `updateCity` (`location:manage`).
- `user-admin-service.ts`: `listAdminUsers` (`user:read_any`). It is read-only.
- `listing-media-service.ts` (`media:manage`):
  - `attachListingImage`, `updateListingImage` (description and position);
  - `deleteListingImage`.
- `shared.ts`: the slug, unique-violation, audit and cache helpers the services share.
- `catalog-service.ts` adds `refreshCatalogCounters()`, an exact recount of the city, bank and category
  counters, for a scheduled job.

**APIs** (all `defineRoute`)

| Method | Path | Notes |
|---|---|---|
| GET | `/api/listings` | `exploreQuerySchema`; `search` rate limit; paginated |
| GET | `/api/listings/[slug]` | 404 unless public |
| GET | `/api/banks`, `/api/locations` | |
| GET, POST | `/api/me/saved-listings` | `watchlist:manage` |
| DELETE | `/api/me/saved-listings/[listingId]` | 204, idempotent |
| GET, POST | `/api/me/saved-searches` | `saved_search:manage`; at most 20 per user |
| PATCH, DELETE | `/api/me/saved-searches/[id]` | 404 for another user's search |
| GET, PATCH | `/api/me/notification-preferences` | `notification_pref:manage` |

## 2. API, type and migration changes

**Contracts other workstreams build on**

| Contract | Where | Notes |
|---|---|---|
| `ListingCard.auctionStatus` | `src/domain/listing.ts` | `null` only on seed-fallback cards |
| `ListingDetail.auction`, `.auctionHistory` | `src/domain/listing.ts` | History is newest first; an undated event comes first |
| `SavedListingCard`, `LocationIndex`, `stateSlug()` | `src/domain/listing.ts` | |
| `AdminListingRow`, `AdminListingDetail`, `AdminAuctionEvent`, `AdminListingStats`, `PublishBlocker`, `findPublishBlockers()` | `src/domain/admin/listing.ts` | Admin-only (D12) |
| `createAdminListingSchema`, `updateAdminListingSchema`, `listingStatusActionSchema`, `createAuctionEventSchema`, `updateAuctionEventSchema`, `adminListingQuerySchema`, param schemas | `src/lib/validation/admin-listing.ts` | |
| `istInputToUtc()`, `toIstInputValue()` | `src/lib/validation/admin-listing.ts` | `datetime-local` (IST) ↔ UTC (D6) |
| `exploreQuerySchema` | `src/lib/validation/listing.ts` | Now the full `ListingFilters` |

**Admin service behaviour Admin (04) can rely on**

*Status changes*
- `/status` actions map to targets: `publish` → PUBLISHED, `unpublish` → DRAFT, `close` → CLOSED,
  `cancel` → CANCELLED, `reinstate` → DRAFT (from CANCELLED only).
- Repeating an action is a no-op. A move outside `LISTING_TRANSITIONS` is a 409.
- A publish that fails its checks is a 409 with `fieldErrors.publish` listing the human-readable
  blockers.

*Slugs*
- Generated from title + locality + city.
- On an update, omitting `slug` lets a draft's slug follow its title. Sending a slug sets it
  explicitly.
- After first publish a changed slug writes a redirect.
- A taken, redirected or reserved slug is a 422 on `slug`.

*Concurrent edits*
- Send `expectedUpdatedAt` (the detail's `updatedAt`). If another admin saved in between, the
  update is a 409.

*Auction events*
- A re-offer is a new event. `isReauction` is set automatically when an earlier event has ended.
- Once an event has started (`termsLocked`), its reserve, EMD, increment, bank and dates are a 409.
- Its notice link, reference, verification date and public contact stay editable.
- Every event on a published listing must have `noticeUrl` (422).

*Deleting*
- Delete is soft, and refused while the listing is published.
- Slugs are never freed.

*Audit and cache*
- Every write is audited after commit, with field names only. Borrower names never reach the audit
  table.
- A write that touches a public listing calls `revalidateTag('listings')`.

*Banks and cities*
- The slug is given or derived at creation and never changes afterwards. Saved searches store bank
  and city slugs, and `/banks/[slug]` and `/cities/[slug]` are public URLs.
- A duplicate name (case-insensitive) or slug is a 409 with `fieldErrors` on that field.
- A city's `state` must be one of `INDIAN_STATES` (`src/domain/listing.ts`), the names the homepage
  map uses.
- A second city with the same name in another state gets the state in its slug, e.g.
  `aurangabad-bihar`. The same name twice in one state is a 409.
- `listingCount` in admin views is a live count of published listings.
- There is no delete. Listings reference both banks and cities with `on delete restrict`.

*Users*
- Named columns only: no password hash, phone or session data is ever selected.
- `locked` means a sign-in lockout is in force now.

*Listing images*
- The browser names only the `publicId` it uploaded (`attachListingImageSchema`). Admin's media
  module verifies it with Cloudinary and passes a `VerifiedListingAsset`
  (`src/domain/admin/media.ts`) to `attachListingImage`.
- The asset must sit in `bank-seal/listings/<listingId>/` and be served from `res.cloudinary.com`
  (422 otherwise).
- At most 20 images per listing, and each asset once (409 otherwise).
- Positions stay 0…n-1. Moving an image shifts the others.
- `deleteListingImage` returns `removedPublicId` for the caller to delete from Cloudinary after
  commit. It is null for pre-Cloudinary seed images.

**Migration needs**
- 0004 must be applied to a Neon **development branch** first (`npm run db:migrate`). After that, run
  `npm run db:seed`.
- 0004 is not purely additive. It swaps the `listing_status` enum, which D7 required. The swap is
  covered by `src/db/migrations.test.ts`, which runs 0004 over rows in every old status.
- No new dependencies or env names. `ws` and `@neondatabase/serverless` were already installed.

## 3. Commands and results

| Command | Result |
|---|---|
| `npm run typecheck` | clean |
| `npm run lint` | clean |
| `npm test` | 17 files, 153 tests passing |
| `npm run build:check` | passes; the new routes are listed as dynamic |

The Data tests run against PGlite (in-process Postgres) with the real migrations applied:

| File | Tests | What it covers |
|---|---|---|
| `src/db/migrations.test.ts` | 2 | Migrations apply from empty; 0004 runs over old-status data |
| `src/server/repositories/auction-sql.test.ts` | 2 | SQL/TS parity at boundary instants, plus 200 random histories |
| `src/server/repositories/listing-repository.test.ts` | 20 | Scope, filters, paging, price drops, history |
| `src/test/data-api.test.ts` | 16 | Route modules end to end: envelope, 400/401/403/404/422, isolation, CSRF |
| `src/server/services/admin/listing-admin-service.test.ts` | 22 | Admin write rules, with the real audit writer and a forced slug race |
| `src/lib/validation/admin-listing.test.ts` | 9 | IST conversion, notice URLs, cross-field rules |
| `src/server/services/admin/catalog-media-user.test.ts` | 13 | Banks, cities, users, images and the counter refresh |
| `src/domain/indian-states.test.ts` | 1 | `INDIAN_STATES` matches the map's GeoJSON |

Three groups of guards were mutation-checked:
- the parity test;
- four listing rules: history lock, slug redirect, publish blockers, reserved slugs;
- three rules from the second commit: upload folder, duplicate city, position rewrite.

Each broken rule failed a test.

The catalog tests found one real bug before it shipped. In a single-table select, drizzle drops table
names from SQL expressions, so a correlated subquery's `banks.id` turned into the subquery's own
`id`. Every live count came out as 0. The repository now joins a grouped count instead.

**Not exercised:** `withTransaction` over a real Neon WebSocket pool. The tests substitute PGlite's
transaction. The first manual QA step below covers it.

## 4. Manual QA

Run these on a Neon dev branch only.

1. `npm run db:migrate`, then `npm run db:seed`. Every listing should have exactly one row in
   `auctions`:
   ```sql
   select count(*) from listings l
   where not exists (select 1 from auctions a where a.listing_id = l.id);
   -- expect 0
   ```
2. `GET /api/listings`. Only UPCOMING and LIVE cards are returned, and each has `auctionStatus`.
   - Add `?auctionStatus=ended` to see ended ones.
   - Add `?minReserveInr=5000000&maxReserveInr=1000` to get a 400 with `fieldErrors.maxReserveInr`.
3. `GET /api/listings/<a seeded slug>` returns `auction` and `auctionHistory`.
4. Set one listing to draft in SQL. Its slug should now return 404.
5. Signed in as a buyer:
   - `POST /api/me/saved-listings` with `{ "listingId": … }` twice returns 201, then 200.
   - `GET` lists the listing.
   - `DELETE` returns 204.
6. From a server action or script with an admin session:
   - create a draft and try to publish it: 409 with blockers;
   - add a description and an auction with a notice link, then publish;
   - check the listing appears in `/api/listings` and in `audit_logs`.

## 5. Remaining work and cross-team requests

**Still to do in 02**
- A follow-up migration that drops the deprecated inline auction columns on `listings`, once 0004 has
  been verified on production data (D8 step 4).

**Requests to other workstreams**
- **08 UI wiring:**
  - `/explore/page.tsx` still parses only its old keys. It should parse the whole
    `exploreQuerySchema` (state, bank, possession, reserve range, auction status).
  - `buildExploreHref` should carry those keys too.
  - Cards can show `auctionStatus`.
- **07 SEO:**
  - `/listings/[slug]` should answer an old slug with a 301, using
    `findRedirectedSlug(oldSlug)` from the listing repository.
  - `robots.ts` should disallow `/admin`.
- **04 Admin:**
  - Build the routes on the service functions above.
  - Route params: `adminListingIdParamSchema`, `adminAuctionParamSchema`.
  - PATCH `…/auctions/[auctionId]` should call `cancelAuctionEvent` for a cancel action and
    `updateAuctionEvent` otherwise.
  - Forms fill `datetime-local` inputs with `toIstInputValue`.
  - For images, `POST …/media` takes `attachListingImageSchema`, verifies the `publicId` with
    Cloudinary in `src/server/media/**`, then calls `attachListingImage`. `DELETE` calls
    `deleteListingImage`, then removes `removedPublicId` from Cloudinary.
  - Catalog param schema: `catalogIdParamSchema`. City and user table queries:
    `adminCityQuerySchema`, `adminUserQuerySchema`.
- **06 Notifications:** schedule `refreshCatalogCounters()` from a cron route under
  `/api/internal/jobs/`. It is idempotent and writes only changed rows. Until then the homepage
  counters show whatever the seed left.
- **Integration:** please confirm ownership of `src/lib/validation/account.ts`. It holds the
  `/api/me` schemas. §5 gives Data `validation/{listing,admin-*}`, and this file sits next to them.
- **Everyone:**
  - The slugs `ask`, `new`, `edit` and `search` are reserved. `/api/listings/ask` is a static route
    beside `[slug]`.
  - Admin URLs use the listing `id`, never the slug.

## 6. Existing UI preserved

No component, page or style changed. The homepage, explore and detail pages render through the same
services. Their cards and detail now read the auction event, and the seed fallback produces the same
shapes.

The homepage cache key moved from `homepage-data-v2` to `-v3`, so an entry cached before the card shape
changed is never served.

Seed-fallback detail pages now show `auctionEndsAt` as empty instead of repeating the start time. This
is a correction: the old value was invented.
