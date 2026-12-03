# Deploying Bank Seal

Hosted on Vercel, with Neon for the database, Cloudinary for images and Amazon SES for email.

## Before the first launch

- [ ] **Deal with the sample listings.** On 2026-12-03 the production database held 32 listings, all of
      them our sample data but with ordinary references (`BS-…`). Visitors and Google would take them for real
      auctions. Either unpublish them in `/admin`, or run `npx tsx --env-file=.env.local src/db/seed.ts`, which marks
      them as demonstration data (and adds about 170 more).
- [ ] Set the environment variables below in Vercel, for Production and Preview separately.
- [ ] Create the first admin: `npm run admin:create`. It writes to the database named in `.env.local`.
- [ ] Replace the placeholder contact in `src/features/legal/privacy-policy.ts`. The account deletion
      instructions in `/account/settings` point to it.
- [ ] Run migration 0005. Until then article pages, `/careers`, the sitemap and their admin pages fail. It only adds tables
      and columns, so the code already running is unaffected.
- [ ] Replace the dummy articles and jobs with real ones, in `/admin`. Dummy ones carry a hidden mark that keeps them out
      of search engines, and editing one does not remove it: delete it and write a new one.
- [ ] Write the three pages the footer links to: About, Case Studies and Contact.
- [ ] Confirm or remove "70+ Happy Clients" and "1–3 days" (`stats-band.tsx`, and the sign-in page). No data
      backs them.
- [ ] Email: see below. Until it works, nobody can reset a password.
- [ ] Submit `/sitemap.xml` in Google Search Console.

## Environment variables

`.env.example` explains each one.

| Variable | Needed for | If missing |
|---|---|---|
| `DATABASE_URL` | everything | the site does not start |
| `APP_URL`, `NEXT_PUBLIC_APP_URL` | sign-in, links in emails, the sitemap | sign-in is refused on a custom domain |
| `SESSION_SECRET`, `CSRF_SECRET` | sign-in and every form | every form fails |
| `EMAIL_PROVIDER=ses`, `EMAIL_FROM`, `AWS_REGION`, AWS keys | all email | no email, including password resets |
| `SES_SNS_TOPIC_ARN` | stopping mail to addresses that bounce | bounces are ignored, which can get SES suspended |
| `CRON_SECRET` | reminders, new-listing emails, cleanup | the daily jobs are refused |
| `CLOUDINARY_URL` | uploading listing images | admins see "uploads are not set up" |
| `GOOGLE_SITE_VERIFICATION`, `NEXT_PUBLIC_GA_MEASUREMENT_ID` | Search Console, Analytics | both stay off |

Give Preview deployments their own database and their own Cloudinary account, and `EMAIL_PROVIDER=console`. The
daily cleanup deletes Cloudinary files its database does not know about.

Images and PDFs in articles and jobs, and applicants' CVs, are kept in the database (4 MB each), not in Cloudinary.

## Email

1. Verify the sender domain in SES (SPF, DKIM and DMARC), and ask AWS for production access.
2. Create an SNS topic for bounces and complaints, and subscribe `https://<site>/api/webhooks/ses` to it. The site
   confirms the subscription by itself.
3. Set the variables above, then use "Forgot password?" with your own address.

The jobs in `vercel.json` run daily: reminders at 09:00 India time, new-listing emails at 10:00, cleanup at 03:00.
`/admin/notifications` shows what was sent. A run sends for up to 50 seconds and at most 5,000 emails a day
(`src/server/jobs/notifications.ts`), so run the jobs hourly if that stops being enough.

## Releasing

Every push runs the checks in `.github/workflows/ci.yml`. Deploy only when they are green.

**Database changes** are never applied by a deployment:

1. `npm run db:generate`, then read the SQL.
2. Create a Neon branch from production, and run the migration there first.
3. Run it on production **before** deploying code that needs it, and only if the code already running can live
   with it. If not, split it: add first, deploy, and remove in a later migration.

   `npm run db:migrate` reads `.env`, not `.env.local`. To use the latter:
   `node --env-file=.env.local node_modules/drizzle-kit/bin.cjs migrate`.

After deploying, check the homepage, one listing, signing in, and `/admin`.

## Undoing a release

- **Code:** promote the previous deployment in Vercel. Builds from before 3 December 2026 cannot be restored:
  migration 0004 removed a status they query.
- **Data:** Neon can restore the database to an earlier minute, within the history your plan keeps. Restore to a
  new branch, check it, then switch `DATABASE_URL`. Practise this once before launch.

## Watching it

- Vercel logs: search for `"level":"error"`. Each error page shows a reference that matches its log line.
- Set an uptime check on `/api/banks`, which also proves that the database answers.
- `/admin` shows recent changes; the `audit_logs` table has sign-ins and security events.
