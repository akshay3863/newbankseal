# Deploying Bank Seal

Hosted on Vercel, with Neon for the database, Cloudinary for images and Amazon SES for email.

## Before the first launch

- [ ] **Remove the dummy listings.** All 200 listings in the production database are dummy data (`DEMO-…` references),
      there for testing. They are kept out of search engines, but visitors can see them. Unpublish them in `/admin`.
- [ ] Set the environment variables below in Vercel, for Production and Preview separately.
- [ ] Create the first admin: `npm run admin:create`. It writes to the database named in `.env.local`.
- [ ] Replace the placeholder contact in `src/features/legal/privacy-policy.ts`. The account deletion
      instructions in `/account/settings` point to it.
- [ ] Replace the dummy articles and jobs with real ones, in `/admin`. Dummy ones carry a hidden mark that keeps them out
      of search engines, and editing one does not remove it: delete it and write a new one.
- [ ] Add your company's own details to `src/app/about/page.tsx` (who you are, since when) and, if you want them public, a
      phone number and address to `src/app/contact/page.tsx`.
- [ ] Replace the two invented case studies, in `/admin/articles`.
- [ ] Read `/admin/messages` regularly: nobody is emailed when someone uses the contact form.
- [ ] Confirm or remove "70+ Happy Clients" and "1–3 days" (`stats-band.tsx`, and the sign-in page). No data
      backs them.
- [ ] Email: see below. Until it works, nobody can reset a password.
- [ ] Submit `/sitemap.xml` in Google Search Console.
- [ ] Firebase: enable Google sign-in and authorise the domain (see below). Without it there is no Google button.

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
| `GA_SERVICE_ACCOUNT_EMAIL`, `GA_SERVICE_ACCOUNT_PRIVATE_KEY` (and optionally `GA_PROPERTY_ID`) | `/admin/analytics` | the page shows setup steps |
| `NEXT_PUBLIC_FIREBASE_API_KEY`, `_AUTH_DOMAIN`, `_PROJECT_ID`, `_APP_ID` | Google sign-in | no Google button |

Give Preview deployments their own database and their own Cloudinary account, and `EMAIL_PROVIDER=console`. The
daily cleanup deletes Cloudinary files its database does not know about.

Images and PDFs in articles and jobs, and applicants' CVs, are kept in the database (4 MB each), not in Cloudinary.

Production's GA4 stream is `G-TERNB7RVC8` (stream 16527128087). The local one, `G-H0S0ZZWG07`, stays in
`.env.local` so testing never lands in the live reports.

## Sign-in with Google

It goes through Firebase project `banksealproperty-3863`. The browser gets an ID token from Firebase; the server
verifies it against Google's public keys (`src/server/auth/firebase-token.ts`), so no service account is needed.
The four `NEXT_PUBLIC_FIREBASE_*` values are the web app's public config, not secrets.

1. Firebase console → Authentication → Sign-in method: enable **Google**.
2. Authentication → Settings → Authorised domains: add `banksealproperty.com` and `www.banksealproperty.com`
   (`localhost` is there by default).
3. Google sign-in only signs in. Someone with no account is taken to finish sign-up, which still asks for a mobile
   number, a city and a state. Mobile numbers are not verified: no SMS is sent. Accounts with admin access cannot use Google: they sign in with their password.

## Analytics

Visits are measured with GA4 for signed-in users and signed-out visitors. Anyone with admin access is never
measured: the tag is not loaded for them on any page, and a browser an admin has used stays switched off after
they sign out (`src/components/layout/analytics.tsx`). Nothing that identifies a person is sent — no user id, name,
email or search text; a listing is named by its public slug.

1. Create a GA4 property and a web stream, set its time zone to India, and set `NEXT_PUBLIC_GA_MEASUREMENT_ID`.
   Keep Enhanced measurement on: it supplies page views, scrolls, outbound clicks and engagement time.
2. Under Admin → Custom definitions, create these custom dimensions, each named exactly as its parameter. GA only
   reports a parameter from the day it is registered.

   | Parameter | Scope | Feeds |
   |---|---|---|
   | `listing` | Event | per-listing views, saves, shares, notice opens, questions |
   | `method` | Event | how listings were shared |
   | `file_kind` | Event | downloads |
   | `element_label` | Event | buttons and links clicked |
   | `visitor_type` | User | signed-in members against guests |

3. In Google Cloud, enable the Google Analytics Data API **and the Google Analytics Admin API**, create a service
   account and a JSON key for it.
4. In GA, Admin → Property access management, add the service account's email with the Viewer role.
5. Set `GA_SERVICE_ACCOUNT_EMAIL` and `GA_SERVICE_ACCOUNT_PRIVATE_KEY`, and open `/admin/analytics`. The property is
   found from `NEXT_PUBLIC_GA_MEASUREMENT_ID`, so each environment reads its own (local `G-H0S0ZZWG07`, live
   `G-TERNB7RVC8`). `GA_PROPERTY_ID` (the numeric id, never the `G-…` one) is only needed to read a different property.

The events the site sends are listed in `src/lib/analytics.ts`. To report a new click from server-rendered markup, add
`data-track="<event>"` and `data-track-<param>="…"`; the event and parameter must both be in that file's lists.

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
