import { NextRequest } from 'next/server';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SessionContext } from '@/server/auth/session';
import { createTestDb, type TestDb } from './db';
import { IDS, insertFixtures } from './fixtures';

/**
 * 02 acceptance, end to end: the real route modules, `defineRoute`, services and
 * repositories against PGlite. Only the session, request context, audit sink and logger
 * are stubbed. The clock is real, so these assert on shape and scoping rather than on
 * which fixture auctions are currently live.
 */

const state = vi.hoisted(() => {
  process.env.SESSION_SECRET = 's'.repeat(40);
  process.env.CSRF_SECRET = 'c'.repeat(40);
  process.env.APP_URL = 'http://localhost:3000';
  // Any value makes the services take the database path rather than the seed fallback.
  process.env.DATABASE_URL = 'postgres://pglite@localhost/test';
  return { db: undefined as unknown as TestDb, session: null as SessionContext | null };
});

vi.mock('@/db/client', () => ({
  get db() {
    return state.db;
  },
}));
vi.mock('@/server/security/request-context', () => ({
  getRequestContext: async () => ({
    ipAddress: '203.0.113.9',
    userAgent: 'vitest',
    requestId: 'req-data-api',
    origin: 'http://localhost:3000',
    referer: null,
  }),
  getAllowedOrigins: () => ['http://localhost:3000'],
}));
vi.mock('@/server/auth/current-user', () => ({ getCurrentSession: vi.fn(async () => state.session) }));
vi.mock('@/server/services/audit-service', () => ({ recordAudit: vi.fn(async () => undefined) }));
vi.mock('@/lib/logger', () => ({ logger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));

const { CSRF_COOKIE, CSRF_HEADER, issueCsrfToken } = await import('@/server/security/csrf');
const listingsRoute = await import('@/app/api/listings/route');
const listingRoute = await import('@/app/api/listings/[slug]/route');
const banksRoute = await import('@/app/api/banks/route');
const locationsRoute = await import('@/app/api/locations/route');
const savedListingsRoute = await import('@/app/api/me/saved-listings/route');
const savedListingRoute = await import('@/app/api/me/saved-listings/[listingId]/route');
const savedSearchesRoute = await import('@/app/api/me/saved-searches/route');
const savedSearchRoute = await import('@/app/api/me/saved-searches/[id]/route');
const preferencesRoute = await import('@/app/api/me/notification-preferences/route');

const ORIGIN = 'http://localhost:3000';

const sessionFor = (id: string): SessionContext => ({
  sessionId: `sess-${id}`,
  persistent: false,
  user: { id, email: `${id}@example.com`, fullName: 'Test User', role: 'buyer', status: 'active', emailVerifiedAt: null },
});

const get = (path: string) => new NextRequest(`${ORIGIN}${path}`);

async function send(method: 'POST' | 'PATCH' | 'DELETE', path: string, body?: unknown): Promise<NextRequest> {
  const token = await issueCsrfToken('c'.repeat(40));
  const headers = new Headers({ origin: ORIGIN, cookie: `${CSRF_COOKIE}=${token}`, [CSRF_HEADER]: token });
  if (body !== undefined) headers.set('content-type', 'application/json');
  return new NextRequest(`${ORIGIN}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
}

const ctx = (params: Record<string, string>) => ({ params: Promise.resolve(params) });

// Assertions probe arbitrary response JSON; typing each shape here would only restate
// the contracts the routes are already compiled against.
async function read(response: Response) {
  if (response.status === 204) return { status: 204, body: null };
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return { status: response.status, body: (await response.json()) as { data: any; error: any; meta: any } };
}

let ids: Map<string, string>;

beforeAll(async () => {
  state.db = await createTestDb();
  ids = await insertFixtures(state.db);
}, 30_000);

beforeEach(() => {
  state.session = null;
});

describe('GET /api/listings', () => {
  it('returns a page in the envelope with paging in meta, and only public listings', async () => {
    const { status, body } = await read(await listingsRoute.GET(get('/api/listings?perPage=50&auctionStatus=ended')));
    expect(status).toBe(200);
    expect(body?.error).toBeNull();
    expect(body?.meta.pagination).toMatchObject({ page: 1, perPage: 50 });
    const slugs = (body?.data as Array<{ slug: string }>).map((item) => item.slug);
    for (const hidden of ['status-draft', 'status-closed', 'status-cancelled', 'deleted-published']) {
      expect(slugs).not.toContain(hidden);
    }
  });

  it('answers 400 with field errors for an invalid query', async () => {
    const { status, body } = await read(await listingsRoute.GET(get('/api/listings?perPage=1000&minReserveInr=-5')));
    expect(status).toBe(400);
    expect(body?.error.code).toBe('BAD_REQUEST');
    expect(Object.keys(body?.error.fieldErrors ?? {})).toEqual(expect.arrayContaining(['perPage', 'minReserveInr']));
  });

  it('rejects an inverted reserve range', async () => {
    const { status } = await read(await listingsRoute.GET(get('/api/listings?minReserveInr=500&maxReserveInr=100')));
    expect(status).toBe(400);
  });
});

describe('GET /api/listings/[slug]', () => {
  it('returns a published listing with its auction history', async () => {
    const { status, body } = await read(await listingRoute.GET(get('/api/listings/three-events'), ctx({ slug: 'three-events' })));
    expect(status).toBe(200);
    expect(body?.data.auctionHistory).toHaveLength(3);
    expect(body?.data.borrowerName).toEqual({ locked: true });
  });

  it('answers 404 for a draft, a malformed slug and an unknown one alike', async () => {
    for (const slug of ['status-draft', 'NOT_A_SLUG', 'no-such-listing']) {
      const { status } = await read(await listingRoute.GET(get(`/api/listings/${slug}`), ctx({ slug })));
      expect(status).toBe(404);
    }
  });
});

describe('reference data', () => {
  it('lists banks without their gated contact columns', async () => {
    const { body } = await read(await banksRoute.GET(get('/api/banks')));
    expect(body?.data.map((bank: { slug: string }) => bank.slug)).toEqual(['sbi', 'hdfc-bank']);
    expect(Object.keys(body?.data[0])).not.toEqual(expect.arrayContaining(['contactPhone']));
  });

  it('lists only states and cities with public inventory', async () => {
    const { body } = await read(await locationsRoute.GET(get('/api/locations')));
    expect(body?.data.states.map((state: { slug: string }) => state.slug)).toEqual(['maharashtra', 'tamil-nadu']);
    const pune = body?.data.cities.find((city: { slug: string }) => city.slug === 'pune');
    // Counted live under publicScope — 8 published Pune fixtures — not read from the
    // denormalised `cities.listing_count`, which the fixture deliberately sets to 9.
    expect(pune.listingCount).toBe(8);
  });
});

describe('/api/me/saved-listings', () => {
  it('requires a signed-in user', async () => {
    expect((await read(await savedListingsRoute.GET(get('/api/me/saved-listings')))).status).toBe(401);
    const post = await send('POST', '/api/me/saved-listings', { listingId: ids.get('live-now') });
    expect((await read(await savedListingsRoute.POST(post))).status).toBe(401);
  });

  it('saves idempotently, lists, and removes', async () => {
    state.session = sessionFor(IDS.userA);
    const listingId = ids.get('live-now');

    const first = await read(await savedListingsRoute.POST(await send('POST', '/api/me/saved-listings', { listingId })));
    const second = await read(await savedListingsRoute.POST(await send('POST', '/api/me/saved-listings', { listingId })));
    expect([first.status, second.status]).toEqual([201, 200]);

    const listed = await read(await savedListingsRoute.GET(get('/api/me/saved-listings')));
    expect(listed.body?.data.map((card: { slug: string }) => card.slug)).toEqual(['live-now']);
    expect(listed.body?.meta.pagination.total).toBe(1);

    const removed = await savedListingRoute.DELETE(
      await send('DELETE', `/api/me/saved-listings/${listingId}`),
      ctx({ listingId: listingId ?? '' }),
    );
    expect(removed.status).toBe(204);
    expect((await read(await savedListingsRoute.GET(get('/api/me/saved-listings')))).body?.data).toEqual([]);
  });

  it('refuses to save a draft with the same 404 as an unknown id', async () => {
    state.session = sessionFor(IDS.userA);
    for (const listingId of [ids.get('status-draft'), '99999999-0000-4000-8000-000000000000']) {
      const response = await savedListingsRoute.POST(await send('POST', '/api/me/saved-listings', { listingId }));
      expect(response.status).toBe(404);
    }
  });

  it('never shows one user the listings another saved', async () => {
    state.session = sessionFor(IDS.userA);
    await savedListingsRoute.POST(await send('POST', '/api/me/saved-listings', { listingId: ids.get('undated') }));
    state.session = sessionFor(IDS.userB);
    expect((await read(await savedListingsRoute.GET(get('/api/me/saved-listings')))).body?.data).toEqual([]);
  });
});

describe('/api/me/saved-searches', () => {
  it('creates with alerts off by default and rejects an owner field', async () => {
    state.session = sessionFor(IDS.userA);
    const created = await read(
      await savedSearchesRoute.POST(await send('POST', '/api/me/saved-searches', { name: 'Pune flats', filters: { city: 'pune' } })),
    );
    expect(created.status).toBe(201);
    expect(created.body?.data).toMatchObject({ name: 'Pune flats', frequency: 'DAILY', alertsEnabled: false });

    const smuggled = await savedSearchesRoute.POST(
      await send('POST', '/api/me/saved-searches', { name: 'Mine', filters: { city: 'pune' }, userId: IDS.userB }),
    );
    expect(smuggled.status).toBe(422);
  });

  it('rejects a search with no criteria', async () => {
    state.session = sessionFor(IDS.userA);
    const response = await savedSearchesRoute.POST(await send('POST', '/api/me/saved-searches', { name: 'All', filters: {} }));
    expect(response.status).toBe(422);
  });

  it("answers 404 when a user edits or deletes another user's search", async () => {
    state.session = sessionFor(IDS.userA);
    const created = await read(
      await savedSearchesRoute.POST(await send('POST', '/api/me/saved-searches', { name: 'Chennai', filters: { city: 'chennai' } })),
    );
    const id = created.body?.data.id as string;

    state.session = sessionFor(IDS.userB);
    const patch = await savedSearchRoute.PATCH(await send('PATCH', `/api/me/saved-searches/${id}`, { alertsEnabled: true }), ctx({ id }));
    const remove = await savedSearchRoute.DELETE(await send('DELETE', `/api/me/saved-searches/${id}`), ctx({ id }));
    expect([patch.status, remove.status]).toEqual([404, 404]);
    expect((await read(await savedSearchesRoute.GET(get('/api/me/saved-searches')))).body?.data).toEqual([]);

    state.session = sessionFor(IDS.userA);
    const own = await read(
      await savedSearchRoute.PATCH(await send('PATCH', `/api/me/saved-searches/${id}`, { alertsEnabled: true, frequency: 'WEEKLY' }), ctx({ id })),
    );
    expect(own.body?.data).toMatchObject({ alertsEnabled: true, frequency: 'WEEKLY' });
  });
});

describe('/api/me/notification-preferences', () => {
  it('defaults every optional email to off, then persists a change', async () => {
    state.session = sessionFor(IDS.userB);
    const initial = await read(await preferencesRoute.GET(get('/api/me/notification-preferences')));
    expect(initial.body?.data).toEqual({ auctionReminders: false, savedSearchDigests: false, updatedAt: null });

    const updated = await read(
      await preferencesRoute.PATCH(await send('PATCH', '/api/me/notification-preferences', { auctionReminders: true })),
    );
    expect(updated.body?.data).toMatchObject({ auctionReminders: true, savedSearchDigests: false });

    const again = await read(await preferencesRoute.GET(get('/api/me/notification-preferences')));
    expect(again.body?.data.auctionReminders).toBe(true);
  });

  it('rejects a state-changing request without a CSRF token', async () => {
    state.session = sessionFor(IDS.userB);
    const request = new NextRequest(`${ORIGIN}/api/me/notification-preferences`, {
      method: 'PATCH',
      headers: { origin: ORIGIN, 'content-type': 'application/json' },
      body: JSON.stringify({ auctionReminders: false }),
    });
    expect((await preferencesRoute.PATCH(request)).status).toBe(403);
  });
});
