import { eq, sql } from 'drizzle-orm';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { files, jobs } from '@/db/schema';
import { fromPlainText } from '@/domain/rich-text';
import { AppError } from '@/lib/errors';
import { detectFileType } from '@/lib/file-types';
import { articleSchema, contactSchema, jobSchema, richTextSchema } from '@/lib/validation/content';
import type { SessionContext } from '@/server/auth/session';
import { createTestDb, type TestDb } from '@/test/db';
import { IDS, insertFixtures } from '@/test/fixtures';

/** Articles, jobs, applications and uploaded files, on PGlite. */

const state = vi.hoisted(() => ({ db: undefined as unknown as TestDb }));
vi.mock('@/db/client', () => ({
  get db() {
    return state.db;
  },
}));
vi.mock('@/db/transaction', () => ({
  withTransaction: (work: (tx: unknown) => Promise<unknown>) => state.db.transaction((tx) => work(tx)),
}));
vi.mock('next/cache', () => ({ revalidateTag: vi.fn(), unstable_cache: (load: unknown) => load }));
vi.mock('@/lib/logger', () => ({ logger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));

const content = await import('./content-admin-service');
const messages = await import('./message-admin-service');
const contact = await import('../contact-service');
const jobService = await import('../job-service');
const fileService = await import('../file-service');
const { findArticle, findPublishedArticles } = await import('@/server/repositories/content-repository');

const admin: SessionContext = {
  sessionId: 'sess-admin',
  persistent: false,
  user: { id: IDS.userA, email: 'admin@example.com', fullName: 'Admin', role: 'admin', status: 'active', emailVerifiedAt: null },
};
const buyer: SessionContext = { ...admin, user: { ...admin.user, id: IDS.userB, email: 'buyer@example.com', role: 'buyer' } };
const context = { ipAddress: '10.0.0.1', userAgent: 'test', requestId: 'r1', origin: null, referer: null };

const pdf = { name: 'cv.pdf', type: 'application/pdf', data: Buffer.from('%PDF-1.4 test') };
const page = { slug: '', content: fromPlainText('Some words.'), attachmentId: null, seoTitle: '', seoDescription: '', publish: true };
const article = (changes: object = {}) =>
  articleSchema.parse({ ...page, kind: 'article', title: 'How EMD works', excerpt: 'What the deposit is and when it comes back.', coverImageUrl: null, ...changes });
const job = (changes: object = {}) =>
  jobSchema.parse({
    ...page,
    title: 'Research Associate',
    summary: 'Check bank notices and keep listings right.',
    city: 'Pune',
    state: 'Maharashtra',
    employmentType: 'full_time',
    workplace: 'onsite',
    salaryMinInr: 300_000,
    salaryMaxInr: null,
    closesOn: null,
    ...changes,
  });

async function rejection(promise: Promise<unknown>): Promise<AppError> {
  const error = await promise.then(() => null, (caught: unknown) => caught);
  if (!(error instanceof AppError)) throw new Error(`expected an AppError, got ${String(error)}`);
  return error;
}
const statusOf = async (promise: Promise<unknown>) => (await rejection(promise)).status;

beforeAll(async () => {
  state.db = await createTestDb();
  await insertFixtures(state.db);
});

describe('rich text', () => {
  const withLink = (href: string) => ({
    type: 'doc',
    content: [{ type: 'paragraph', content: [{ type: 'text', text: 'x', marks: [{ type: 'link', attrs: { href } }] }] }],
  });

  it('refuses script links, outside images and unknown kinds of content', () => {
    expect(richTextSchema.safeParse(withLink('https://rbi.org.in')).success).toBe(true);
    for (const href of ['javascript:alert(1)', ' JavaScript:alert(1)', 'data:text/html,x', '//evil.example']) {
      expect(richTextSchema.safeParse(withLink(href)).success, href).toBe(false);
    }
    const node = (inner: object) => richTextSchema.safeParse({ type: 'doc', content: [inner] }).success;
    expect(node({ type: 'image', attrs: { src: 'https://evil.example/x.png' } })).toBe(false);
    expect(node({ type: 'iframe' })).toBe(false);
  });
});

describe('articles', () => {
  it('are public only while published, and a published address stays fixed', async () => {
    const { id } = await content.saveArticle(admin, null, article({ publish: false }));
    expect(await findArticle('article', 'how-emd-works')).toBeNull();
    await content.saveArticle(admin, id, article());
    expect(await findArticle('article', 'how-emd-works')).toMatchObject({ title: 'How EMD works', isDemo: false });
    await content.saveArticle(admin, id, article({ slug: 'moved' }));
    expect((await content.getAdminArticle(admin, id)).slug).toBe('how-emd-works');

    const second = await content.saveArticle(admin, null, article());
    expect((await content.getAdminArticle(admin, second.id)).slug).toBe('how-emd-works-2');
    expect((await rejection(content.saveArticle(admin, null, article({ slug: 'how-emd-works' })))).fieldErrors).toHaveProperty('slug');
  });

  it('appear only in their own section', async () => {
    await content.saveArticle(admin, null, article({ kind: 'case_study', title: 'A flat in Pune' }));
    expect(await findArticle('case_study', 'a-flat-in-pune')).not.toBeNull();
    expect(await findArticle('article', 'a-flat-in-pune')).toBeNull();
    expect((await findPublishedArticles(50, { kind: 'article' })).map((card) => card.slug)).not.toContain('a-flat-in-pune');
  });

  it('are for admins only', async () => {
    expect(await statusOf(content.saveArticle(buyer, null, article()))).toBe(403);
    expect(await statusOf(content.listApplications(buyer, { page: 1 }))).toBe(403);
    expect(await statusOf(fileService.storePublicFile(buyer, pdf))).toBe(403);
  });
});

describe('files', () => {
  it('are recognised by their contents, not their name', () => {
    expect(detectFileType(pdf.data)).toBe('application/pdf');
    expect(detectFileType(Buffer.from('<script>alert(1)</script>'))).toBeNull();
    expect(detectFileType(Buffer.from('<svg onload=alert(1)>'))).toBeNull();
  });

  it('keeps a CV to its owner and hiring staff', async () => {
    const cv = await fileService.storeResume(buyer, pdf);
    expect((await fileService.openFile(buyer, cv.id)).data.equals(pdf.data)).toBe(true);
    expect((await fileService.openFile(admin, cv.id)).name).toBe('cv.pdf');
    expect(await statusOf(fileService.openFile(null, cv.id))).toBe(404);
    const stranger = { ...buyer, user: { ...buyer.user, id: '40000000-0000-4000-8000-000000000099' } };
    expect(await statusOf(fileService.openFile(stranger, cv.id))).toBe(404);
  });
});

describe('applying', () => {
  const details = { fullName: 'Asha Rao', phone: '+919876543210', message: null };

  it('works once per open job, with a CV of your own, and the job then cannot be deleted', async () => {
    const { id } = await content.saveJob(admin, null, job());
    const othersCv = await fileService.storeResume(admin, pdf);
    const apply = (resumeId: string) => jobService.applyToJob(buyer, 'research-associate', { ...details, resumeId }, context);
    expect((await rejection(apply(othersCv.id))).fieldErrors).toHaveProperty('resumeId');

    const cv = await fileService.storeResume(buyer, pdf);
    await apply(cv.id);
    expect(await statusOf(apply(cv.id))).toBe(409);
    expect(await jobService.getMyApplications(buyer)).toMatchObject([{ status: 'received', job: { slug: 'research-associate' } }]);

    const [application] = (await content.listApplications(admin, { page: 1, job: id })).items;
    expect(application).toMatchObject({ email: 'buyer@example.com', resume: { id: cv.id } });
    await content.answerApplication(admin, application!.id, { status: 'shortlisted', note: 'Call on Monday' });
    const mine = await jobService.getMyApplications(buyer);
    expect(mine[0]?.status).toBe('shortlisted');
    expect(JSON.stringify(mine)).not.toContain('Monday');

    expect(await statusOf(content.deleteJob(admin, id))).toBe(409);
  });

  it('is refused after the last day', async () => {
    const { id } = await content.saveJob(admin, null, job({ title: 'Old job', closesOn: '2020-01-31' }));
    const [row] = await state.db.select().from(jobs).where(eq(jobs.id, id));
    expect(row?.closesAt?.toISOString()).toBe('2020-01-31T18:29:00.000Z');
    const cv = await fileService.storeResume(buyer, pdf);
    expect(await statusOf(jobService.applyToJob(buyer, 'old-job', { ...details, resumeId: cv.id }, context))).toBe(409);
    expect((await jobService.getOpenJobs()).map((open) => open.slug)).not.toContain('old-job');
    await content.deleteJob(admin, id);
  });
});

describe('contact messages', () => {
  it('come from anyone, and only admins read and answer them', async () => {
    const input = contactSchema.parse({ fullName: 'Asha Rao', email: 'Asha@Example.com', phone: '', message: 'Is this auction still on?' });
    await contact.sendMessage(null, input, context);
    expect(await statusOf(messages.listMessages(buyer, { page: 1 }))).toBe(403);
    const [message] = (await messages.listMessages(admin, { page: 1, status: 'new' })).items;
    expect(message).toMatchObject({ email: 'asha@example.com', phone: null });
    await messages.setMessageStatus(admin, message!.id, 'contacted');
    expect((await messages.listMessages(admin, { page: 1, status: 'new' })).total).toBe(0);
  });
});

describe('daily clean-up', () => {
  it('removes old uploads nothing uses, and keeps the rest', async () => {
    const store = async (name: string) => (await fileService.storePublicFile(admin, { ...pdf, name })).id;
    const [attached, inText, cover, unused] = [await store('a'), await store('b'), await store('c'), await store('d')];
    await content.saveArticle(
      admin,
      null,
      article({
        title: 'With files',
        attachmentId: attached,
        coverImageUrl: `/files/${cover}`,
        content: { type: 'doc', content: [...(page.content.content ?? []), { type: 'image', attrs: { src: `/files/${inText}`, alt: '' } }] },
      }),
    );
    const sent = await state.db.execute(sql`select resume_id from job_applications`);
    await state.db.update(files).set({ createdAt: sql`now() - interval '2 days'` });
    const recent = await store('recent');

    await fileService.purgeUnusedFiles();
    const left = (await state.db.select({ id: files.id }).from(files)).map((file) => file.id);
    expect(left.sort()).toEqual([attached, inText, cover, recent, (sent.rows[0] as { resume_id: string }).resume_id].sort());
    expect(left).not.toContain(unused);
  });
});
