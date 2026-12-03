# Parallel Implementation Tracker

## Recommended order and ownership
| Phase | Workstream | Prerequisite | Parallel with | Branch suggestion |
|---|---|---|---|---|
| 0 | Foundation/contracts | Audit | None | `feat/bsp-foundation` |
| 1 | Database/API | Foundation | Auth after schema contracts | `feat/bsp-data-api` |
| 1 | Auth/security | Foundation + user schema contract | Data/API | `feat/bsp-auth` |
| 2 | Admin | CRUD contracts + auth guards | User dashboard, notifications, SEO | `feat/bsp-admin` |
| 2 | User dashboard | Saved-item contracts + auth | Admin, notifications, SEO | `feat/bsp-user` |
| 2 | Notifications | Preferences schema | Admin, user, SEO | `feat/bsp-alerts` |
| 2 | SEO | Public routes/data contract | Admin, user, notifications | `feat/bsp-seo` |
| 2 | Existing UI wiring | Public data contract | Admin, user; coordinate SEO files | `feat/bsp-public-wireup` |
| 3 | QA/deploy | Merged work | None | `feat/bsp-release` |

## Shared file ownership
- DB schema/migrations: **Data/API owner only**; other workers propose changes in handoff notes.
- `package.json`, lockfile, `next.config`, root layout, env schema, auth middleware: **integration owner only**.
- Public route files: **UI wiring owner**; SEO owner supplies metadata helpers and change requests, not competing edits.
- Auth config and guards: **Auth owner**.
- Email adapter and cron: **Notifications owner**; auth owner consumes adapter via contract.

Handoff reports live in `handoffs/`, one per workstream, and are pasted into the PR description.

From 2026-12-03 (after 02 merged) work continues directly on `main` rather than on the branches
suggested above. Each workstream's handoff and this board are the record of what landed.

## Each worker must submit
1. Summary and changed files.
2. API/type changes and migration needs.
3. Commands/tests run and results.
4. Manual QA steps.
5. Remaining blockers and cross-team requests.
6. Confirmation existing UI was preserved.

## Claude Code workstream prompt template
> Read `docs/implementation/00-START-HERE.md`, `01-FOUNDATION-CONTRACTS.md`, `01A-FOUNDATION-ADR.md`, and `docs/implementation/<WORKSTREAM>.md`. Inspect the actual repository. You own only this workstream. First identify exact files you plan to modify, dependencies and missing interfaces. Then implement in small commits, preserve existing landing/listing/detail UI, add tests, run lint/typecheck/build as available, and produce the six-point handoff report. Do not touch files assigned to another worker or invent missing credentials; request a contract change instead.

## Progress board
- [x] Audit + contracts approved — `01A-FOUNDATION-ADR.md`, merged to `main` 2026-12-03
- [x] Schema and migrations merged — migration 0004, merged to `main` at `75c6527` on 2026-12-03 (PR #1). Applied to the `production` Neon branch the same day. Handoff: `handoffs/02-DATA-API.md`
- [x] Public APIs merged — with the listing and auction admin write service, same merge. The bank, city, user and listing-image admin services followed on `main` (`5877e1e`). 02 is complete apart from the later column drop
- [x] Auth merged — on `main`. Handoff: `handoffs/03-AUTH.md`
- [x] Admin merged — on `main`. Handoff: `handoffs/04-09-PRODUCT.md`
- [x] User dashboard merged — same handoff
- [x] Notifications merged — same handoff. Needs an SES account to deliver anything
- [x] SEO merged — same handoff
- [x] Existing UI integrated — same handoff
- [ ] E2E, security and deployment complete — tests, CI and the security audit are done; the launch list in `docs/deployment/README.md` is not
