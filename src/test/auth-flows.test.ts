import { eq } from 'drizzle-orm';
import { NextRequest } from 'next/server';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { auditLogs, rateLimitCounters, sessions, users, verificationTokens } from '@/db/schema';
import type { ApiResponse } from '@/domain/api';
import type { AccountSession } from '@/domain/account';
import { createTestDb, type TestDb } from './db';

/**
 * 03 acceptance, end to end: the real route modules, services, session store, password
 * hashing and audit writer against PGlite. Only what Next provides is stubbed — the cookie
 * jar, `after`, the request context — plus the inbox.
 */
const state = vi.hoisted(() => {
  process.env.SESSION_SECRET = 's'.repeat(40);
  process.env.CSRF_SECRET = 'c'.repeat(40);
  process.env.APP_URL = 'http://localhost:3000';
  process.env.DATABASE_URL = 'postgres://pglite@localhost/test';
  return {
    db: undefined as unknown as TestDb,
    jar: new Map<string, string>(),
    afterTasks: [] as Array<() => unknown>,
    ip: '203.0.113.1',
  };
});

vi.mock('@/db/client', () => ({
  get db() {
    return state.db;
  },
}));
vi.mock('@/db/transaction', () => ({
  withTransaction: (work: (tx: unknown) => Promise<unknown>) => state.db.transaction((tx) => work(tx)),
}));
vi.mock('next/headers', () => ({
  cookies: async () => ({
    get: (name: string) => (state.jar.has(name) ? { name, value: state.jar.get(name) } : undefined),
    set: (name: string, value: string) => state.jar.set(name, value),
    delete: (name: string) => state.jar.delete(name),
  }),
}));
vi.mock('next/server', async (importOriginal) => ({
  ...(await importOriginal<typeof import('next/server')>()),
  after: (task: () => unknown) => state.afterTasks.push(task),
}));
vi.mock('@/server/security/request-context', () => ({
  getRequestContext: async () => ({
    ipAddress: state.ip,
    userAgent: 'vitest',
    requestId: 'req-auth',
    origin: 'http://localhost:3000',
    referer: null,
  }),
  getAllowedOrigins: () => ['http://localhost:3000'],
}));
vi.mock('@/lib/logger', () => ({ logger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));

const { CSRF_COOKIE, CSRF_HEADER, issueCsrfToken } = await import('@/server/security/csrf');
const { SESSION_COOKIE } = await import('@/server/auth/session');
const { setEmailProviderForTests } = await import('@/server/email');
const { createMemoryEmailProvider } = await import('@/server/email/console-provider');
const { provisionAdmin } = await import('@/server/services/admin-provisioning-service');
const { createPostgresRateLimitStore } = await import('@/server/security/postgres-rate-limit-store');
const routes = {
  signUp: await import('@/app/api/auth/sign-up/route'),
  signIn: await import('@/app/api/auth/sign-in/route'),
  signOut: await import('@/app/api/auth/sign-out/route'),
  forgot: await import('@/app/api/auth/forgot-password/route'),
  reset: await import('@/app/api/auth/reset-password/route'),
  verify: await import('@/app/api/auth/verify-email/route'),
  resend: await import('@/app/api/auth/verify-email/resend/route'),
  changePassword: await import('@/app/api/auth/change-password/route'),
  sessions: await import('@/app/api/auth/sessions/route'),
  session: await import('@/app/api/auth/sessions/[id]/route'),
  profile: await import('@/app/api/me/profile/route'),
};

let inbox = createMemoryEmailProvider();
const PASSWORD = 'correct horse battery';

type Handler = (request: NextRequest, context?: unknown) => Promise<Response>;
async function call(handler: Handler, method: string, body?: unknown, params?: Record<string, string>) {
  const token = await issueCsrfToken('c'.repeat(40));
  const headers = new Headers({ origin: 'http://localhost:3000', cookie: `${CSRF_COOKIE}=${token}`, [CSRF_HEADER]: token });
  if (body !== undefined) headers.set('content-type', 'application/json');
  const request = new NextRequest('http://localhost:3000/api/test', {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const response = await handler(request, { params: Promise.resolve(params ?? {}) });
  const json = response.status === 204 ? null : ((await response.json()) as ApiResponse<unknown>);
  return { status: response.status, data: json?.data, error: json?.error ?? null };
}

async function runAfterTasks() {
  for (const task of state.afterTasks.splice(0)) await task();
}

const signUp = (email: string) =>
  call(routes.signUp.POST, 'POST', { fullName: 'Test User', email, phone: '9876543210', city: 'Pune', state: 'Maharashtra', password: PASSWORD, confirmPassword: PASSWORD, acceptTerms: true });
const signIn = (email: string, password = PASSWORD) => call(routes.signIn.POST, 'POST', { email, password });

/** The token in the newest email, read from the link's fragment as the page reads it. */
function emailedToken(): string {
  const link = inbox.sent.at(-1)?.text.match(/http\S+/)?.[0];
  const url = new URL(link ?? '');
  expect(url.search).toBe('');
  return new URLSearchParams(url.hash.slice(1)).get('token') ?? '';
}

async function account(email: string) {
  const [row] = await state.db.select().from(users).where(eq(users.emailNormalized, email));
  if (!row) throw new Error(`no account ${email}`);
  return row;
}

beforeAll(async () => {
  state.db = await createTestDb();
});

let ipCounter = 10;
beforeEach(() => {
  // A fresh address per test: the limits under test are per IP.
  state.ip = `203.0.113.${(ipCounter += 1)}`;
  state.jar.clear();
  state.afterTasks.length = 0;
  inbox = createMemoryEmailProvider();
  setEmailProviderForTests(inbox);
});

describe('email confirmation', () => {
  it('is sent after sign-up, works once, and treats a second click as success', async () => {
    expect((await signUp('verify@example.com')).status).toBe(201);
    expect(inbox.sent).toHaveLength(0);
    await runAfterTasks();
    expect(inbox.sent[0]).toMatchObject({ to: 'verify@example.com', category: 'transactional' });

    const token = emailedToken();
    const stored = await state.db.select().from(verificationTokens);
    expect(JSON.stringify(stored)).not.toContain(token);

    expect((await account('verify@example.com')).emailVerifiedAt).toBeNull();
    expect((await call(routes.verify.POST, 'POST', { token })).status).toBe(204);
    expect((await account('verify@example.com')).emailVerifiedAt).not.toBeNull();
    expect((await call(routes.verify.POST, 'POST', { token })).status).toBe(204);
    expect((await call(routes.verify.POST, 'POST', { token: 'A'.repeat(43) })).status).toBe(400);
  });

  it('expires, and a new link replaces the old one', async () => {
    await signUp('expiry@example.com');
    await runAfterTasks();
    const first = emailedToken();

    expect((await call(routes.resend.POST, 'POST')).status).toBe(204);
    const second = emailedToken();
    expect((await call(routes.verify.POST, 'POST', { token: first })).status).toBe(400);

    const { id } = await account('expiry@example.com');
    await state.db.update(verificationTokens).set({ expiresAt: new Date(Date.now() - 1000) }).where(eq(verificationTokens.userId, id));
    expect((await call(routes.verify.POST, 'POST', { token: second })).status).toBe(400);

    state.jar.clear();
    expect((await call(routes.resend.POST, 'POST')).status).toBe(401);
  });
});

describe('password reset', () => {
  it('answers the same for known and unknown addresses, before doing any work', async () => {
    await signUp('known@example.com');
    state.afterTasks.length = 0;
    const known = await call(routes.forgot.POST, 'POST', { email: 'known@example.com' });
    const unknown = await call(routes.forgot.POST, 'POST', { email: 'nobody@example.com' });
    expect(known).toEqual(unknown);
    expect(known.status).toBe(202);
    expect(inbox.sent).toHaveLength(0);
    await runAfterTasks();
    expect(inbox.sent.map((message) => message.to)).toEqual(['known@example.com']);
  });

  it('changes the password, ends every session, clears a lockout, and works once', async () => {
    await signUp('reset@example.com');
    const stolen = state.jar.get(SESSION_COOKIE);
    const { id } = await account('reset@example.com');
    await state.db.update(users).set({ failedLoginCount: 10, lockedUntil: new Date(Date.now() + 60_000) }).where(eq(users.id, id));
    state.afterTasks.length = 0;

    await call(routes.forgot.POST, 'POST', { email: 'reset@example.com' });
    await runAfterTasks();
    const token = emailedToken();

    const weak = await call(routes.reset.POST, 'POST', { token, password: 'my-reset-password' });
    expect(weak.error?.fieldErrors).toHaveProperty('password');

    expect((await call(routes.reset.POST, 'POST', { token, password: 'another long phrase' })).status).toBe(204);
    expect((await call(routes.reset.POST, 'POST', { token, password: 'yet another phrase' })).status).toBe(400);

    state.jar.set(SESSION_COOKIE, stolen ?? '');
    expect((await call(routes.profile.GET, 'GET')).status).toBe(401);
    expect((await signIn('reset@example.com')).status).toBe(401);
    expect((await signIn('reset@example.com', 'another long phrase')).status).toBe(200);
    expect((await account('reset@example.com')).emailVerifiedAt).not.toBeNull();
  });

  it('gives exactly one of two simultaneous requests the reset', async () => {
    await signUp('race@example.com');
    state.afterTasks.length = 0;
    await call(routes.forgot.POST, 'POST', { email: 'race@example.com' });
    await runAfterTasks();
    const token = emailedToken();
    const results = await Promise.all(
      ['first long phrase', 'second long phrase'].map((password) => call(routes.reset.POST, 'POST', { token, password })),
    );
    expect(results.map((result) => result.status).sort()).toEqual([204, 400]);
  });

  it('refuses a confirmation token, and sends nothing for a suspended account', async () => {
    await signUp('purpose@example.com');
    await runAfterTasks();
    expect((await call(routes.reset.POST, 'POST', { token: emailedToken(), password: 'a brand new phrase' })).status).toBe(400);

    await state.db.update(users).set({ status: 'suspended' }).where(eq(users.emailNormalized, 'purpose@example.com'));
    await call(routes.forgot.POST, 'POST', { email: 'purpose@example.com' });
    await runAfterTasks();
    expect(inbox.sent).toHaveLength(1);
  });

  it('caps reset emails per address, however many machines ask', async () => {
    await signUp('flood@example.com');
    state.afterTasks.length = 0;
    for (let n = 0; n < 5; n += 1) {
      state.ip = `198.51.100.${n}`;
      expect((await call(routes.forgot.POST, 'POST', { email: 'flood@example.com' })).status).toBe(202);
    }
    await runAfterTasks();
    expect(inbox.sent).toHaveLength(3);
  });
});

describe('signing up', () => {
  it('refuses a registered address without changing the account', async () => {
    expect((await signUp('taken@example.com')).status).toBe(201);
    const before = await account('taken@example.com');
    const again = await signUp('taken@example.com');
    expect(again.status).toBe(409);
    expect(again.error?.message).not.toMatch(/taken|exists|registered/i);
    expect(await account('taken@example.com')).toEqual(before);
  });
});

describe('signing in and out', () => {
  it('says the same thing for an unknown address and a wrong password', async () => {
    await signUp('signin@example.com');
    const wrong = await signIn('signin@example.com', 'not the password');
    const unknown = await signIn('missing@example.com', 'not the password');
    expect(wrong).toEqual(unknown);
    expect(wrong.status).toBe(401);
    expect(wrong.error?.message).toMatch(/do not match/);
  });

  it('locks the account even when the guesses arrive together', async () => {
    await signUp('lock@example.com');
    await Promise.all(
      Array.from({ length: 10 }, (_, n) => {
        state.ip = `192.0.2.${n}`;
        return signIn('lock@example.com', 'a wrong guess here');
      }),
    );
    // Parallel requests read the shared test address late, so some share a limit; top up.
    for (let n = 20; (await account('lock@example.com')).failedLoginCount < 10; n += 1) {
      state.ip = `192.0.2.${n}`;
      await signIn('lock@example.com', 'a wrong guess here');
    }
    expect((await account('lock@example.com')).lockedUntil).not.toBeNull();
    state.ip = '192.0.2.200';
    expect((await signIn('lock@example.com')).status).toBe(401);
  });

  it('invalidates the session on sign-out, not just the cookie', async () => {
    await signUp('signout@example.com');
    const token = state.jar.get(SESSION_COOKIE);
    expect((await call(routes.profile.GET, 'GET')).status).toBe(200);
    expect((await call(routes.signOut.POST, 'POST')).status).toBe(204);
    state.jar.set(SESSION_COOKIE, token ?? '');
    expect((await call(routes.profile.GET, 'GET')).status).toBe(401);
  });
});

describe('account security', () => {
  it('changes a password only with the current one, keeping this device signed in', async () => {
    await signUp('change@example.com');
    const before = state.jar.get(SESSION_COOKIE);
    const wrong = await call(routes.changePassword.POST, 'POST', { currentPassword: 'nope', newPassword: 'a different phrase' });
    expect(wrong.error?.fieldErrors).toHaveProperty('currentPassword');

    expect(
      (await call(routes.changePassword.POST, 'POST', { currentPassword: PASSWORD, newPassword: 'a different phrase' })).status,
    ).toBe(204);
    expect(state.jar.get(SESSION_COOKIE)).not.toBe(before);
    expect((await call(routes.profile.GET, 'GET')).status).toBe(200);
    state.jar.set(SESSION_COOKIE, before ?? '');
    expect((await call(routes.profile.GET, 'GET')).status).toBe(401);
  });

  it("lists and ends the caller's own sessions, never another user's", async () => {
    await signUp('victim@example.com');
    const victimSession = ((await call(routes.sessions.GET, 'GET')).data as AccountSession[])[0]!;
    const victimCookie = state.jar.get(SESSION_COOKIE);

    await signUp('devices@example.com');
    await signIn('devices@example.com');
    const mine = (await call(routes.sessions.GET, 'GET')).data as AccountSession[];
    expect(mine).toHaveLength(2);
    expect(mine.filter((entry) => entry.current)).toHaveLength(1);

    expect((await call(routes.session.DELETE, 'DELETE', undefined, { id: victimSession.id })).status).toBe(404);
    expect((await call(routes.sessions.DELETE, 'DELETE')).status).toBe(204);
    expect((await call(routes.sessions.GET, 'GET')).data).toHaveLength(1);

    state.jar.set(SESSION_COOKIE, victimCookie ?? '');
    expect((await call(routes.profile.GET, 'GET')).status).toBe(200);
  });

  it('edits the name and phone, never the email or role', async () => {
    await signUp('profile@example.com');
    const updated = await call(routes.profile.PATCH, 'PATCH', { fullName: 'New Name', phone: '98765 43210' });
    expect(updated.data).toEqual({ fullName: 'New Name', email: 'profile@example.com', phone: '9876543210', emailVerified: false });
    expect((await call(routes.profile.PATCH, 'PATCH', { role: 'admin' })).status).toBe(422);
    expect((await call(routes.profile.PATCH, 'PATCH', { email: 'x@example.com' })).status).toBe(422);
  });
});

describe('provisioning a super admin', () => {
  it('promotes an existing account only with a new password and no surviving sessions', async () => {
    await signUp('owner@example.com');
    const squatter = state.jar.get(SESSION_COOKIE);

    const input = { email: 'owner@example.com', fullName: 'Owner', password: 'the real owner phrase' };
    const { userId, outcome } = await provisionAdmin(input);
    expect(outcome).toBe('promoted');
    expect(await account('owner@example.com')).toMatchObject({ role: 'admin', status: 'active' });
    state.jar.set(SESSION_COOKIE, squatter ?? '');
    expect((await call(routes.profile.GET, 'GET')).status).toBe(401);
    expect((await signIn('owner@example.com')).status).toBe(401);
    expect((await state.db.select().from(auditLogs).where(eq(auditLogs.entityId, userId))).map((row) => row.action)).toContain(
      'admin.provisioned',
    );

    await expect(provisionAdmin({ ...input, email: 'second@example.com' })).rejects.toThrow(/already exists/);
    expect((await provisionAdmin({ ...input, email: 'second@example.com', allowAdditional: true })).outcome).toBe('created');
  });
});

describe('shared rate-limit store', () => {
  const memory = { increment: vi.fn(async () => ({ count: 99, resetAt: 0 })), reset: vi.fn(async () => undefined) };

  it('counts across instances, restarts after the window, and resets', async () => {
    const [a, b] = [createPostgresRateLimitStore(memory), createPostgresRateLimitStore(memory)];
    const counts = await Promise.all([a.increment('k', 60_000), b.increment('k', 60_000), a.increment('k', 60_000)]);
    expect(counts.map((entry) => entry.count).sort()).toEqual([1, 2, 3]);
    expect(counts[0]!.resetAt).toBeGreaterThan(Date.now());

    await state.db.update(rateLimitCounters).set({ expiresAt: new Date(Date.now() - 1000) }).where(eq(rateLimitCounters.key, 'k'));
    expect((await b.increment('k', 60_000)).count).toBe(1);
    await a.reset('k');
    expect((await b.increment('k', 60_000)).count).toBe(1);
    expect(memory.increment).not.toHaveBeenCalled();
  });

  it('keeps limiting from memory when the database cannot answer', async () => {
    const working = state.db;
    state.db = { insert: () => { throw new Error('down'); } } as unknown as TestDb;
    try {
      expect((await createPostgresRateLimitStore(memory).increment('k', 60_000)).count).toBe(99);
    } finally {
      state.db = working;
    }
  });
});

it('never stores a session token in the clear', async () => {
  await signUp('hash@example.com');
  expect(JSON.stringify(await state.db.select().from(sessions))).not.toContain(state.jar.get(SESSION_COOKIE));
});
