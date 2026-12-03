import { createSign, generateKeyPairSync } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { NextRequest } from 'next/server';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  auctions,
  emailSuppressions,
  listings,
  notificationDeliveries,
  notificationPreferences,
  savedSearches,
  users,
  watchlistItems,
} from '@/db/schema';
import type { EmailMessage } from '@/server/email';
import { createTestDb, type TestDb } from './db';
import { IDS, insertFixtures, NOW } from './fixtures';

/**
 * 06 acceptance: the real jobs, queries, templates and webhook routes on PGlite, at the
 * fixtures' `NOW`. Only the inbox is stubbed, so nothing can reach a real address.
 */
const TOPIC = 'arn:aws:sns:ap-south-1:123456789012:ses-events';
const state = vi.hoisted(() => {
  process.env.SESSION_SECRET = 's'.repeat(40);
  process.env.CSRF_SECRET = 'c'.repeat(40);
  process.env.APP_URL = 'http://localhost:3000';
  process.env.CRON_SECRET = 'cron'.repeat(12);
  process.env.SES_SNS_TOPIC_ARN = 'arn:aws:sns:ap-south-1:123456789012:ses-events';
  return { db: undefined as unknown as TestDb };
});

vi.mock('@/db/client', () => ({
  get db() {
    return state.db;
  },
}));
vi.mock('@/server/security/request-context', () => ({
  getRequestContext: async () => ({ ipAddress: '203.0.113.5', userAgent: 'vitest', requestId: 'req', origin: null, referer: null }),
  getAllowedOrigins: () => ['http://localhost:3000'],
}));
vi.mock('@/server/auth/current-user', () => ({ getCurrentSession: vi.fn(async () => null) }));
vi.mock('@/lib/logger', () => ({ logger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));

const { sendAuctionReminders, sendSavedSearchDigests } = await import('@/server/jobs/notifications');
const { sendEmail, setEmailProviderForTests } = await import('@/server/email');
const remindersRoute = await import('@/app/api/internal/jobs/auction-reminders/route');
const unsubscribeRoute = await import('@/app/api/webhooks/unsubscribe/route');
const sesRoute = await import('@/app/api/webhooks/ses/route');

const HOUR = 3_600_000;
const later = (hours: number) => new Date(NOW.getTime() + hours * HOUR);

let ids: Map<string, string>;
let inbox: EmailMessage[] = [];
let outage = false;

const id = (slug: string) => ids.get(slug) ?? '';
const save = (userId: string, ...slugs: string[]) =>
  state.db.insert(watchlistItems).values(slugs.map((slug) => ({ userId, listingId: id(slug) })));

beforeAll(async () => {
  state.db = await createTestDb();
  ids = await insertFixtures(state.db);
  await state.db.update(users).set({ emailVerifiedAt: NOW }).where(eq(users.id, IDS.userA));
  // Tomorrow morning: 11 Dec, 07:30 in India.
  await state.db.update(auctions).set({ startsAt: later(20) }).where(eq(auctions.listingId, id('price-low')));
  await state.db.update(auctions).set({ startsAt: later(20) }).where(eq(auctions.listingId, id('status-draft')));
  await state.db.update(auctions).set({ startsAt: later(20) }).where(eq(auctions.listingId, id('status-cancelled')));
});

beforeEach(async () => {
  inbox = [];
  outage = false;
  setEmailProviderForTests({
    name: 'memory',
    async send(message) {
      if (outage) throw Object.assign(new Error(`could not reach ${message.to}`), { name: 'ServiceUnavailable' });
      inbox.push(message);
      return { provider: 'memory', messageId: `m${inbox.length}` };
    },
  });
  for (const table of [notificationDeliveries, emailSuppressions, watchlistItems, savedSearches, notificationPreferences]) {
    await state.db.delete(table);
  }
  await state.db.insert(notificationPreferences).values(
    [IDS.userA, IDS.userB].map((userId) => ({ userId, auctionReminders: true, savedSearchDigests: true })),
  );
});

describe('auction reminders', () => {
  it('go to people who asked, for auctions about to start, once', async () => {
    await save(IDS.userA, 'price-low', 'price-high', 'live-now', 'status-draft', 'status-cancelled', 'undated');
    // Opted in, but never confirmed the address: it may be someone else's.
    await save(IDS.userB, 'price-low');

    // Two overlapping runs, then a third.
    const runs = await Promise.all([sendAuctionReminders(NOW), sendAuctionReminders(NOW)]);
    await sendAuctionReminders(later(1));
    expect(runs.reduce((total, run) => total + run.sent, 0)).toBe(1);

    expect(inbox).toHaveLength(1);
    const [message] = inbox;
    expect(message).toMatchObject({ to: 'user0@example.com', category: 'reminder', subject: 'Auction on 11 Dec 2026: Listing price-low' });
    expect(message?.text).toContain('11 Dec 2026, 07:30 am, India time');
    expect(message?.text).toContain('http://localhost:3000/listings/price-low');
  });

  it('are not sent once the preference is off', async () => {
    await save(IDS.userA, 'price-low');
    await state.db.update(notificationPreferences).set({ auctionReminders: false });
    expect(await sendAuctionReminders(NOW)).toMatchObject({ sent: 0 });
  });

  it('are retried after a failure, but not straight away', async () => {
    await save(IDS.userA, 'price-low');
    outage = true;
    expect(await sendAuctionReminders(NOW)).toMatchObject({ failed: 1, sent: 0 });
    const [row] = await state.db.select().from(notificationDeliveries);
    expect(row).toMatchObject({ status: 'failed', attempts: 1, lastError: 'ServiceUnavailable' });
    expect(JSON.stringify(row)).not.toContain('user0@');

    outage = false;
    expect(await sendAuctionReminders(later(0.1))).toMatchObject({ sent: 0 });
    expect(await sendAuctionReminders(later(0.3))).toMatchObject({ sent: 1 });
    expect(await sendAuctionReminders(later(0.4))).toMatchObject({ sent: 0 });
  });

  it('stop a run when the mail service is down, leaving the rest untouched', async () => {
    const soon = ['price-low', 'price-high', 'three-events', 'chennai-flat', 'price-raised'];
    await save(IDS.userA, ...soon);
    for (const slug of soon) await state.db.update(auctions).set({ startsAt: later(20) }).where(eq(auctions.listingId, id(slug)));
    outage = true;
    expect(await sendAuctionReminders(NOW)).toMatchObject({ failed: 3 });
    expect(await state.db.select().from(notificationDeliveries)).toHaveLength(3);
  });
});

describe('saved-search emails', () => {
  const search = (values: Partial<typeof savedSearches.$inferInsert> = {}) =>
    state.db.insert(savedSearches).values({
      userId: IDS.userA,
      name: 'Cheap in Pune',
      filters: { city: 'pune', maxReserveInr: 2_000_000 },
      alertsEnabled: true,
      createdAt: later(-48),
      ...values,
    });
  // Open throughout the fortnight these tests move through.
  beforeEach(() => state.db.update(auctions).set({ startsAt: later(24 * 30) }).where(eq(auctions.listingId, id('price-low'))));
  afterAll(() => state.db.update(auctions).set({ startsAt: later(20) }).where(eq(auctions.listingId, id('price-low'))));
  const publish = (slug: string, at: Date) => state.db.update(listings).set({ publishedAt: at }).where(eq(listings.id, id(slug)));

  it('cover what matched since the last one, and say nothing when nothing did', async () => {
    await search();
    await publish('price-low', later(-1));
    await publish('price-high', later(-1));

    expect(await sendSavedSearchDigests(NOW)).toMatchObject({ sent: 1 });
    expect(inbox[0]).toMatchObject({ category: 'digest', subject: '1 new auction: Cheap in Pune' });
    expect(inbox[0]?.text).toContain('Listing price-low');
    expect(inbox[0]?.text).not.toContain('price-high');

    // Not due again today; tomorrow there is nothing new.
    await sendSavedSearchDigests(later(1));
    await sendSavedSearchDigests(later(24));
    expect(inbox).toHaveLength(1);
    await publish('price-low', later(25));
    await sendSavedSearchDigests(later(48));
    expect(inbox).toHaveLength(2);
  });

  it('keep the same window when sending fails, so nothing is missed', async () => {
    await search();
    await publish('price-low', later(-1));
    outage = true;
    expect(await sendSavedSearchDigests(NOW)).toMatchObject({ failed: 1 });
    outage = false;
    expect(await sendSavedSearchDigests(later(1))).toMatchObject({ sent: 1 });
    expect(inbox[0]?.text).toContain('Listing price-low');
  });

  it('follow the chosen frequency and both switches', async () => {
    await publish('price-low', later(-1));
    await search({ name: 'weekly', frequency: 'weekly' });
    await search({ name: 'off', alertsEnabled: false });
    expect(await sendSavedSearchDigests(NOW)).toMatchObject({ sent: 0 });
    expect(await sendSavedSearchDigests(later(24 * 5))).toMatchObject({ sent: 1 });
    expect(inbox.map((message) => message.subject)).toEqual(['1 new auction: weekly']);

    await state.db.update(notificationPreferences).set({ savedSearchDigests: false });
    await search({ name: 'account switch off' });
    expect(await sendSavedSearchDigests(NOW)).toMatchObject({ sent: 0 });
  });
});

describe('unsubscribing', () => {
  const call = (handler: (request: NextRequest) => Promise<Response>, method: string, url: string) =>
    handler(new NextRequest(url, { method }));

  it('works from the link in the email, without signing in, and only for that kind', async () => {
    await save(IDS.userA, 'price-low');
    await sendAuctionReminders(NOW);
    const url = inbox[0]?.unsubscribeUrl ?? '';
    expect(inbox[0]?.text).toContain('http://localhost:3000/unsubscribe?token=');

    const opened = await call(unsubscribeRoute.GET, 'GET', url);
    expect(opened.status).toBe(303);
    expect(opened.headers.get('location')).toMatch(/^http:\/\/localhost:3000\/unsubscribe\?token=/);
    const preference = async () =>
      (await state.db.select().from(notificationPreferences).where(eq(notificationPreferences.userId, IDS.userA)))[0];
    expect(await preference()).toMatchObject({ auctionReminders: true });

    expect((await call(unsubscribeRoute.POST, 'POST', url)).status).toBe(204);
    expect(await preference()).toMatchObject({ auctionReminders: false, savedSearchDigests: true });
  });

  it("refuses a link altered to name another user or another kind", async () => {
    await save(IDS.userA, 'price-low');
    await sendAuctionReminders(NOW);
    const url = inbox[0]?.unsubscribeUrl ?? '';
    for (const forged of [url.replace(IDS.userA, IDS.userB), url.replace('auctionReminders', 'savedSearchDigests')]) {
      expect(forged).not.toBe(url);
      expect((await call(unsubscribeRoute.POST, 'POST', forged)).status).toBe(401);
    }
  });
});

describe('bounces and complaints', () => {
  const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const CERT = 'https://sns.ap-south-1.amazonaws.com/cert.pem';

  function signed(event: object, changes: Record<string, string> = {}) {
    const message: Record<string, string> = {
      Type: 'Notification',
      MessageId: 'm-1',
      TopicArn: TOPIC,
      Message: JSON.stringify(event),
      Timestamp: '2026-12-10T06:00:00.000Z',
      SignatureVersion: '2',
      SigningCertURL: CERT,
      ...changes,
    };
    const text = ['Message', 'MessageId', 'Timestamp', 'TopicArn', 'Type'].map((field) => `${field}\n${message[field]}\n`).join('');
    return { ...message, Signature: createSign('RSA-SHA256').update(text).sign(privateKey, 'base64') };
  }
  const post = (body: object) =>
    sesRoute.POST(new NextRequest('http://localhost:3000/api/webhooks/ses', { method: 'POST', body: JSON.stringify(body) }));
  const bounce = (emailAddress: string, bounceType = 'Permanent') => ({ bounce: { bounceType, bouncedRecipients: [{ emailAddress }] } });

  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(publicKey.export({ type: 'spki', format: 'pem' }) as string)));
  });
  afterEach(() => vi.unstubAllGlobals());

  it('stop all mail to that address, transactional mail included', async () => {
    expect((await post(signed(bounce('User0@Example.com')))).status).toBe(204);
    expect((await post(signed({ complaint: { complainedRecipients: [{ emailAddress: 'angry@example.com' }] } }))).status).toBe(204);
    expect((await state.db.select().from(emailSuppressions)).map((row) => [row.emailNormalized, row.reason]).sort()).toEqual([
      ['angry@example.com', 'complaint'],
      ['user0@example.com', 'bounce'],
    ]);

    await save(IDS.userA, 'price-low');
    expect(await sendAuctionReminders(NOW)).toMatchObject({ suppressed: 1, sent: 0 });
    expect(await sendEmail({ category: 'transactional', to: 'user0@example.com', subject: 's', text: 't', html: 'h' })).toBeNull();
    expect(inbox).toHaveLength(0);
  });

  it('are ignored when temporary', async () => {
    expect((await post(signed(bounce('user0@example.com', 'Transient')))).status).toBe(204);
    expect(await state.db.select().from(emailSuppressions)).toHaveLength(0);
  });

  it('are refused unless Amazon signed them for our topic', async () => {
    const real = signed(bounce('user0@example.com'));
    const forgeries = [
      { ...real, Message: JSON.stringify(bounce('victim@example.com')) },
      signed(bounce('user0@example.com'), { TopicArn: 'arn:aws:sns:ap-south-1:999999999999:other' }),
      signed(bounce('user0@example.com'), { SigningCertURL: 'https://sns.ap-south-1.amazonaws.com.evil.example/cert.pem' }),
      { hello: 'world' },
    ];
    for (const forgery of forgeries) expect((await post(forgery)).status).toBe(401);
    expect(await state.db.select().from(emailSuppressions)).toHaveLength(0);
  });
});

it('scheduled jobs answer only the scheduler', async () => {
  const call = (headers: Record<string, string>) =>
    remindersRoute.GET(new NextRequest('http://localhost:3000/api/internal/jobs/auction-reminders', { headers }));
  expect((await call({})).status).toBe(401);
  expect((await call({ authorization: 'Bearer wrong' })).status).toBe(401);
  expect((await call({ authorization: `Bearer ${'cron'.repeat(12)}` })).status).toBe(200);
});
