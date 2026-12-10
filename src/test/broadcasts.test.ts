import { eq, inArray } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { auditLogs, broadcasts, files, notificationDeliveries, notificationPreferences, pushSubscriptions, users } from '@/db/schema';
import type { PushPayload } from '@/domain/broadcast';
import type { EmailMessage } from '@/server/email';
import type { PushTarget } from '@/server/push';
import { createTestDb, type TestDb } from './db';
import { IDS, insertFixtures, NOW } from './fixtures';

/**
 * Admin broadcasts on PGlite: who they reach, by which channel, exactly once. Only the
 * inbox and the push service are stubbed.
 */
const state = vi.hoisted(() => {
  process.env.SESSION_SECRET = 's'.repeat(40);
  process.env.CSRF_SECRET = 'c'.repeat(40);
  process.env.APP_URL = 'http://localhost:3000';
  process.env.VAPID_PUBLIC_KEY = 'BPublicKeyForTests';
  process.env.VAPID_PRIVATE_KEY = 'private-key-for-tests';
  process.env.VAPID_SUBJECT = 'mailto:test@example.com';
  return { db: undefined as unknown as TestDb };
});

vi.mock('@/db/client', () => ({
  get db() {
    return state.db;
  },
}));
vi.mock('@/lib/logger', () => ({ logger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));

const { processBroadcasts } = await import('@/server/jobs/broadcasts');
const { setEmailProviderForTests } = await import('@/server/email');
const { setPushSenderForTests, isAllowedPushEndpoint } = await import('@/server/push');
const { createBroadcast, listBroadcasts, sendBroadcastTest } = await import('@/server/services/admin/broadcast-admin-service');
const { broadcastSchema } = await import('@/lib/validation/admin-notification');
const { readUnsubscribeToken } = await import('@/server/email/unsubscribe');

/** Verified and active, like userA; userB never confirmed their address. */
const USER_C = '40000000-0000-4000-8000-000000000003';
const SUSPENDED = '40000000-0000-4000-8000-000000000004';
const FCM = 'https://fcm.googleapis.com/fcm/send/';

const admin = {
  sessionId: 's',
  persistent: false,
  user: { id: IDS.userA, email: 'user0@example.com', fullName: 'Test User 0', role: 'admin' as const, status: 'active' as const, emailVerifiedAt: NOW },
};
const buyer = { ...admin, user: { ...admin.user, role: 'buyer' as const } };
const context = { ipAddress: '203.0.113.5', userAgent: 'vitest', requestId: 'req' };

let inbox: EmailMessage[] = [];
let pushed: Array<{ target: PushTarget; payload: PushPayload }> = [];
let outage = false;
let goneEndpoints = new Set<string>();

const draft = (values: Partial<Parameters<typeof createBroadcast>[1]> = {}) => ({
  kind: 'announcement' as const,
  title: 'New auctions in Pune',
  body: 'Forty flats were added this week.\n\nSee them before Friday.',
  imageUrl: null,
  links: [{ label: 'See the auctions', url: '/explore?city=pune' }],
  email: true,
  push: true,
  ...values,
});

beforeAll(async () => {
  state.db = await createTestDb();
  await insertFixtures(state.db);
  await state.db.update(users).set({ emailVerifiedAt: NOW }).where(eq(users.id, IDS.userA));
  await state.db.insert(users).values(
    [
      { id: USER_C, n: 3, status: 'active' as const },
      { id: SUSPENDED, n: 4, status: 'suspended' as const },
    ].map(({ id, n, status }) => ({
      id,
      email: `user${n}@example.com`,
      emailNormalized: `user${n}@example.com`,
      passwordHash: 'not-a-real-hash',
      fullName: `Test User ${n}`,
      status,
      emailVerifiedAt: NOW,
    })),
  );
});

afterAll(() => {
  setEmailProviderForTests(null);
  setPushSenderForTests(null);
});

beforeEach(async () => {
  inbox = [];
  pushed = [];
  outage = false;
  goneEndpoints = new Set();
  setEmailProviderForTests({
    name: 'memory',
    async send(message) {
      if (outage) throw Object.assign(new Error(`could not reach ${message.to}`), { name: 'ServiceUnavailable' });
      inbox.push(message);
      return { provider: 'memory', messageId: `m${inbox.length}` };
    },
  });
  setPushSenderForTests({
    async send(target, payload) {
      if (goneEndpoints.has(target.endpoint)) return 'gone';
      pushed.push({ target, payload });
      return 'sent';
    },
  });
  for (const table of [notificationDeliveries, broadcasts, pushSubscriptions, notificationPreferences, auditLogs, files]) {
    await state.db.delete(table);
  }
  // Only user C asked for news. A has every other email on, which must not count.
  await state.db.insert(notificationPreferences).values([
    { userId: USER_C, announcements: true },
    { userId: IDS.userA, auctionReminders: true, savedSearchDigests: true, announcements: false },
    { userId: SUSPENDED, announcements: true },
  ]);
});

const device = (userId: string, name: string) =>
  state.db.insert(pushSubscriptions).values({ userId, endpoint: `${FCM}${name}`, p256dh: 'p256dh', auth: 'auth' });

describe('who a broadcast reaches', () => {
  it('emails an announcement only to confirmed addresses that asked for news', async () => {
    await createBroadcast(admin, draft({ push: false }), context);
    await processBroadcasts(NOW);

    expect(inbox.map((message) => message.to)).toEqual(['user3@example.com']);
    const [message] = inbox;
    expect(message).toMatchObject({ category: 'announcement', subject: 'New auctions in Pune' });
    expect(message?.category === 'announcement' && message.unsubscribeUrl).toContain('/api/webhooks/unsubscribe?token=');
    expect(message?.html).toContain('href="http://localhost:3000/explore?city=pune"');
    expect(message?.html).toContain('src="http://localhost:3000/brand/email-logo.png"');
    expect(message?.html).toContain('Unsubscribe');
  });

  it('emails a service notice to every open account with a confirmed address, whatever its settings', async () => {
    await createBroadcast(admin, draft({ kind: 'service', push: false }), context);
    await processBroadcasts(NOW);

    // B never confirmed; the suspended account is not open.
    expect(inbox.map((message) => message.to).sort()).toEqual(['user0@example.com', 'user3@example.com']);
    expect(inbox.every((message) => message.category === 'transactional')).toBe(true);
  });

  it('sends browser notifications to every device that allowed them, and forgets the ones that are gone', async () => {
    await device(IDS.userB, 'b-laptop');
    await device(IDS.userB, 'b-phone');
    await device(SUSPENDED, 'suspended');
    goneEndpoints.add(`${FCM}b-phone`);

    await createBroadcast(admin, draft({ email: false }), context);
    await processBroadcasts(NOW);

    expect(inbox).toEqual([]);
    expect(pushed.map((push) => push.target.endpoint)).toEqual([`${FCM}b-laptop`]);
    expect(pushed[0]?.payload).toMatchObject({
      title: 'New auctions in Pune',
      body: 'Forty flats were added this week. See them before Friday.',
      icon: 'http://localhost:3000/brand/notification-icon.png',
      url: 'http://localhost:3000/explore?city=pune',
    });
    const left = await state.db.select({ endpoint: pushSubscriptions.endpoint }).from(pushSubscriptions);
    expect(left.map((row) => row.endpoint).sort()).toEqual([`${FCM}b-laptop`, `${FCM}suspended`]);
  });
});

describe('sending', () => {
  it('reaches each person once, however many runs overlap, then finishes', async () => {
    await device(USER_C, 'c');
    const { id } = await createBroadcast(admin, draft(), context);

    await Promise.all([processBroadcasts(NOW), processBroadcasts(NOW)]);
    await processBroadcasts(NOW);

    expect(inbox).toHaveLength(1);
    expect(pushed).toHaveLength(1);
    const [listed] = await listBroadcasts(admin);
    expect(listed).toMatchObject({ id, status: 'sent', email: { sent: 1 }, push: { sent: 1 }, createdByName: 'Test User 0' });
  });

  it('stops when the mail service keeps failing, and the next run picks those people up', async () => {
    const extra = [5, 6, 7].map((n) => ({
      id: `40000000-0000-4000-8000-00000000000${n}`,
      email: `user${n}@example.com`,
      emailNormalized: `user${n}@example.com`,
      passwordHash: 'not-a-real-hash',
      fullName: `Test User ${n}`,
      status: 'active' as const,
      emailVerifiedAt: NOW,
    }));
    await state.db.insert(users).values(extra);
    try {
      // Five people: A, C and the three above.
      await createBroadcast(admin, draft({ kind: 'service', push: false }), context);
      outage = true;
      expect(await processBroadcasts(NOW)).toMatchObject({ emailsSent: 0, stoppedBy: 'failures' });
      const [stopped] = await listBroadcasts(admin);
      expect(stopped).toMatchObject({ status: 'sending', email: { failed: 3, sent: 0 } });

      outage = false;
      expect(await processBroadcasts(NOW)).toMatchObject({ emailsSent: 5, finished: 1 });
      const [done] = await listBroadcasts(admin);
      expect(done).toMatchObject({ status: 'sent', email: { failed: 0, sent: 5 } });
    } finally {
      await state.db.delete(users).where(inArray(users.id, extra.map((user) => user.id)));
    }
  });

  it('records who sent it', async () => {
    const { id } = await createBroadcast(admin, draft(), context);
    const [entry] = await state.db.select().from(auditLogs).where(eq(auditLogs.entityId, id));
    expect(entry).toMatchObject({ action: 'notification.broadcast', actorUserId: IDS.userA, entityType: 'broadcast' });
  });
});

describe('the admin side', () => {
  it('is for admins only', async () => {
    await expect(createBroadcast(buyer, draft(), context)).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(createBroadcast(null, draft(), context)).rejects.toMatchObject({ code: 'UNAUTHENTICATED' });
  });

  it('never puts a private file in front of everyone', async () => {
    const [cv] = await state.db
      .insert(files)
      .values({ name: 'cv.pdf', contentType: 'application/pdf', size: 3, isPrivate: true, data: Buffer.from('cv!') })
      .returning({ id: files.id });
    await expect(createBroadcast(admin, draft({ imageUrl: `/files/${cv?.id}` }), context)).rejects.toMatchObject({
      code: 'VALIDATION_FAILED',
    });
  });

  it('sends a test to the admin alone, whatever their settings, and records nothing', async () => {
    await device(IDS.userA, 'admin-laptop');
    await device(USER_C, 'c');
    expect(await sendBroadcastTest(admin, draft())).toEqual({ email: 'sent', browsers: 1 });
    expect(inbox.map((message) => [message.to, message.subject])).toEqual([['user0@example.com', '[Test] New auctions in Pune']]);
    expect(await state.db.select().from(notificationDeliveries)).toEqual([]);
    expect(await state.db.select().from(broadcasts)).toEqual([]);
  });

  it('escapes what the admin typed', async () => {
    await createBroadcast(admin, draft({ title: '<script>alert(1)</script>', push: false }), context);
    await processBroadcasts(NOW);
    expect(inbox[0]?.html).not.toContain('<script>');
    expect(inbox[0]?.html).toContain('&lt;script&gt;');
  });
});

describe('input', () => {
  const linkTo = (url: string) => broadcastSchema.safeParse(draft({ links: [{ label: 'Go', url }] })).success;

  it('takes https addresses and pages on this site, and nothing else', () => {
    expect(linkTo('https://example.com/offer')).toBe(true);
    expect(linkTo('/explore?city=pune')).toBe(true);
    for (const url of ['javascript:alert(1)', 'http://example.com', '//evil.example', 'data:text/html,hi', 'https://user:pw@example.com']) {
      expect(linkTo(url)).toBe(false);
    }
  });

  it('needs at least one channel', () => {
    expect(broadcastSchema.safeParse(draft({ email: false, push: false })).success).toBe(false);
  });

  it('only accepts push endpoints at real push services', () => {
    expect(isAllowedPushEndpoint('https://fcm.googleapis.com/fcm/send/abc')).toBe(true);
    expect(isAllowedPushEndpoint('https://web.push.apple.com/abc')).toBe(true);
    for (const endpoint of ['http://fcm.googleapis.com/x', 'https://169.254.169.254/latest', 'https://fcm.googleapis.com.evil.example/x']) {
      expect(isAllowedPushEndpoint(endpoint)).toBe(false);
    }
  });

  it('gives each announcement email a working unsubscribe link', async () => {
    await createBroadcast(admin, draft({ push: false }), context);
    await processBroadcasts(NOW);
    const message = inbox[0];
    const token = new URL(message?.category === 'announcement' ? message.unsubscribeUrl : '').searchParams.get('token');
    expect(await readUnsubscribeToken(token)).toEqual({ userId: USER_C, kind: 'announcements' });
  });
});
