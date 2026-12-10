import 'server-only';

import { and, asc, desc, eq, gt, isNotNull, isNull, lte, ne, or, sql, type SQL } from 'drizzle-orm';
import { db } from '@/db/client';
import { articles, banks, broadcasts, files, jobApplications, jobs } from '@/db/schema';
import type { AdminApplication, AdminArticle, AdminArticleRow, AdminJob, AdminJobRow } from '@/domain/admin/content';
import { MAX_PAGE, type PaginatedResult } from '@/domain/api';
import type { ApplicationStatus, EmploymentType, JobCard, JobDetail, MyApplication, Workplace } from '@/domain/job';
import type { Article, ArticleCard, ArticleKind } from '@/domain/listing';
import type { ApplicationQuery } from '@/lib/validation/content';

/** Articles, jobs, job applications and the files in them. */

const PER_PAGE = 25;
const iso = (value: Date | null) => value?.toISOString() ?? null;
const inr = (paise: bigint | null) => (paise === null ? null : Number(paise) / 100);
const link = (id: string | null, name: string | null) => (id && name ? { id, name } : null);
const count = { total: sql<number>`count(*)::int` };

export async function paginate<T>(
  requested: number,
  rows: (limit: number, offset: number) => Promise<T[]>,
  counted: PromiseLike<Array<{ total: number }>>,
): Promise<PaginatedResult<T>> {
  const page = Math.min(requested, MAX_PAGE);
  const [items, [row]] = await Promise.all([rows(PER_PAGE, (page - 1) * PER_PAGE), counted]);
  const total = row?.total ?? 0;
  return { items, total, page, perPage: PER_PAGE, totalPages: Math.max(1, Math.ceil(total / PER_PAGE)) };
}

// --- Articles ---------------------------------------------------------------------------

const publishedArticle = lte(articles.publishedAt, sql`now()`);

/** Every section, unless given a `kind`. `forSearchEngines` leaves out dummy articles and those with nothing to read. */
export async function findPublishedArticles(
  limit: number,
  { kind, forSearchEngines = false }: { kind?: ArticleKind; forSearchEngines?: boolean },
): Promise<ArticleCard[]> {
  const rows = await db
    .select({
      kind: articles.kind,
      slug: articles.slug,
      title: articles.title,
      excerpt: articles.excerpt,
      coverImageUrl: articles.coverImageUrl,
      readMinutes: articles.readMinutes,
      publishedAt: articles.publishedAt,
    })
    .from(articles)
    .where(and(publishedArticle, kind && eq(articles.kind, kind), forSearchEngines ? and(isNotNull(articles.content), eq(articles.isDemo, false)) : undefined))
    .orderBy(desc(articles.publishedAt))
    .limit(Math.min(Math.max(Math.trunc(limit), 1), 50));
  return rows.map((row) => ({ ...row, publishedAt: iso(row.publishedAt) }));
}

export async function findArticle(kind: ArticleKind, slug: string): Promise<Article | null> {
  const [row] = await db
    .select({ article: articles, fileName: files.name })
    .from(articles)
    .leftJoin(files, eq(files.id, articles.attachmentId))
    .where(and(eq(articles.kind, kind), eq(articles.slug, slug), publishedArticle))
    .limit(1);
  if (!row) return null;
  const { title, excerpt, coverImageUrl, readMinutes, content, attachmentId, seoTitle, seoDescription, isDemo, ...dates } = row.article;
  return {
    kind,
    slug,
    title,
    excerpt,
    coverImageUrl,
    readMinutes,
    content,
    seoTitle,
    seoDescription,
    isDemo,
    attachment: link(attachmentId, row.fileName),
    publishedAt: iso(dates.publishedAt),
    updatedAt: dates.updatedAt.toISOString(),
  };
}

export function findAdminArticles(page: number): Promise<PaginatedResult<AdminArticleRow>> {
  const { id, kind, title, slug, publishedAt, updatedAt } = articles;
  return paginate(
    page,
    async (limit, offset) => {
      const rows = await db
        .select({ id, kind, title, slug, publishedAt, updatedAt })
        .from(articles)
        .orderBy(desc(updatedAt), asc(id))
        .limit(limit)
        .offset(offset);
      return rows.map((row) => ({ ...row, publishedAt: iso(row.publishedAt), updatedAt: row.updatedAt.toISOString() }));
    },
    db.select(count).from(articles),
  );
}

export async function findAdminArticle(id: string): Promise<AdminArticle | null> {
  const [row] = await db
    .select({ article: articles, fileName: files.name })
    .from(articles)
    .leftJoin(files, eq(files.id, articles.attachmentId))
    .where(eq(articles.id, id))
    .limit(1);
  if (!row) return null;
  const { kind, slug, title, excerpt, content, coverImageUrl, attachmentId, seoTitle, seoDescription, publishedAt, updatedAt } = row.article;
  return {
    id,
    kind,
    slug,
    title,
    excerpt,
    content,
    coverImageUrl,
    seoTitle,
    seoDescription,
    attachment: link(attachmentId, row.fileName),
    publishedAt: iso(publishedAt),
    updatedAt: updatedAt.toISOString(),
  };
}

/** Creates one without an id. Null when the id matches nothing. */
export async function saveArticle(id: string | null, values: typeof articles.$inferInsert): Promise<string | null> {
  const [row] = id
    ? await db.update(articles).set(values).where(eq(articles.id, id)).returning({ id: articles.id })
    : await db.insert(articles).values(values).returning({ id: articles.id });
  return row?.id ?? null;
}

export async function deleteArticle(id: string): Promise<boolean> {
  return (await db.delete(articles).where(eq(articles.id, id)).returning({ id: articles.id })).length > 0;
}

// --- Jobs -------------------------------------------------------------------------------

function toJobCard(job: typeof jobs.$inferSelect): JobCard {
  return {
    id: job.id,
    slug: job.slug,
    title: job.title,
    summary: job.summary,
    city: job.city,
    state: job.state,
    employmentType: job.employmentType as EmploymentType,
    workplace: job.workplace as Workplace,
    salaryMinInr: inr(job.salaryMinPaise),
    salaryMaxInr: inr(job.salaryMaxPaise),
    publishedAt: iso(job.publishedAt),
    closesAt: iso(job.closesAt),
  };
}

const publishedJob = lte(jobs.publishedAt, sql`now()`);
const openJob = and(publishedJob, or(isNull(jobs.closesAt), gt(jobs.closesAt, sql`now()`))) as SQL;

export async function findOpenJobs({ forSearchEngines = false } = {}): Promise<JobCard[]> {
  const rows = await db
    .select()
    .from(jobs)
    .where(and(openJob, forSearchEngines ? eq(jobs.isDemo, false) : undefined))
    .orderBy(desc(jobs.publishedAt), asc(jobs.id))
    .limit(200);
  return rows.map(toJobCard);
}

async function findJobWithFile(where: SQL | undefined) {
  const [row] = await db
    .select({ job: jobs, fileName: files.name })
    .from(jobs)
    .leftJoin(files, eq(files.id, jobs.attachmentId))
    .where(where)
    .limit(1);
  if (!row) return null;
  const { content, seoTitle, seoDescription } = row.job;
  return { job: row.job, page: { ...toJobCard(row.job), content, seoTitle, seoDescription, attachment: link(row.job.attachmentId, row.fileName) } };
}

/** Any published job, closed ones included: people who applied keep the link. */
export async function findJob(slug: string): Promise<JobDetail | null> {
  const found = await findJobWithFile(and(eq(jobs.slug, slug), publishedJob));
  if (!found) return null;
  const { job, page } = found;
  return { ...page, isDemo: job.isDemo, isOpen: !job.closesAt || job.closesAt > new Date() };
}

export async function findAdminJob(id: string): Promise<AdminJob | null> {
  const found = await findJobWithFile(eq(jobs.id, id));
  return found && { ...found.page, updatedAt: found.job.updatedAt.toISOString() };
}

export function findAdminJobs(page: number): Promise<PaginatedResult<AdminJobRow>> {
  const applied = db
    .select({ jobId: jobApplications.jobId, total: sql<number>`count(*)::int`.as('applied_total') })
    .from(jobApplications)
    .groupBy(jobApplications.jobId)
    .as('applied');
  const { id, title, slug, publishedAt, closesAt, updatedAt } = jobs;
  return paginate(
    page,
    async (limit, offset) => {
      const rows = await db
        .select({ id, title, slug, publishedAt, closesAt, updatedAt, applicationCount: sql<number>`coalesce(${applied.total}, 0)` })
        .from(jobs)
        .leftJoin(applied, eq(applied.jobId, id))
        .orderBy(desc(updatedAt), asc(id))
        .limit(limit)
        .offset(offset);
      return rows.map((row) => ({
        ...row,
        publishedAt: iso(row.publishedAt),
        closesAt: iso(row.closesAt),
        updatedAt: row.updatedAt.toISOString(),
      }));
    },
    db.select(count).from(jobs),
  );
}

export async function saveJob(id: string | null, values: typeof jobs.$inferInsert): Promise<string | null> {
  const [row] = id
    ? await db.update(jobs).set(values).where(eq(jobs.id, id)).returning({ id: jobs.id })
    : await db.insert(jobs).values(values).returning({ id: jobs.id });
  return row?.id ?? null;
}

/** False when there is no such job. The database refuses while it has applications. */
export async function deleteJob(id: string): Promise<boolean> {
  return (await db.delete(jobs).where(eq(jobs.id, id)).returning({ id: jobs.id })).length > 0;
}

/** Whether another article, or another job, already has this address. */
export async function slugTaken(kind: 'article' | 'job', slug: string, exceptId: string | null): Promise<boolean> {
  const table = kind === 'article' ? articles : jobs;
  const [row] = await db
    .select({ id: table.id })
    .from(table)
    .where(and(eq(table.slug, slug), exceptId ? ne(table.id, exceptId) : undefined))
    .limit(1);
  return Boolean(row);
}

// --- Applications -----------------------------------------------------------------------

/** Null when this person has already applied. */
export async function insertApplication(values: typeof jobApplications.$inferInsert): Promise<string | null> {
  const [row] = await db
    .insert(jobApplications)
    .values(values)
    .onConflictDoNothing({ target: [jobApplications.jobId, jobApplications.userId] })
    .returning({ id: jobApplications.id });
  return row?.id ?? null;
}

export async function findMyApplications(userId: string): Promise<MyApplication[]> {
  const rows = await db
    .select({ application: jobApplications, slug: jobs.slug, title: jobs.title, city: jobs.city })
    .from(jobApplications)
    .innerJoin(jobs, eq(jobs.id, jobApplications.jobId))
    .where(eq(jobApplications.userId, userId))
    .orderBy(desc(jobApplications.createdAt))
    .limit(100);
  return rows.map(({ application, ...job }) => ({
    id: application.id,
    status: application.status as ApplicationStatus,
    appliedAt: application.createdAt.toISOString(),
    job,
  }));
}

export function findApplications(query: ApplicationQuery): Promise<PaginatedResult<AdminApplication>> {
  const where = and(
    query.status ? eq(jobApplications.status, query.status) : undefined,
    query.job ? eq(jobApplications.jobId, query.job) : undefined,
  );
  return paginate(
    query.page,
    async (limit, offset) => {
      const rows = await db
        .select({ application: jobApplications, jobTitle: jobs.title, resumeName: files.name })
        .from(jobApplications)
        .innerJoin(jobs, eq(jobs.id, jobApplications.jobId))
        .leftJoin(files, eq(files.id, jobApplications.resumeId))
        .where(where)
        .orderBy(desc(jobApplications.createdAt), asc(jobApplications.id))
        .limit(limit)
        .offset(offset);
      return rows.map(({ application, jobTitle, resumeName }) => ({
        id: application.id,
        fullName: application.fullName,
        email: application.email,
        phone: application.phone,
        message: application.message,
        resume: link(application.resumeId, resumeName),
        status: application.status as ApplicationStatus,
        note: application.note,
        appliedAt: application.createdAt.toISOString(),
        job: { id: application.jobId, title: jobTitle },
      }));
    },
    db.select(count).from(jobApplications).where(where),
  );
}

export async function updateApplication(id: string, values: { status: ApplicationStatus; note: string | null }): Promise<boolean> {
  const rows = await db
    .update(jobApplications)
    .set({ ...values, updatedAt: new Date() })
    .where(eq(jobApplications.id, id))
    .returning({ id: jobApplications.id });
  return rows.length > 0;
}

// --- Files ------------------------------------------------------------------------------

export async function insertFile(values: Omit<typeof files.$inferInsert, 'size'>): Promise<string> {
  const [row] = await db.insert(files).values({ ...values, size: values.data.length }).returning({ id: files.id });
  if (!row) throw new Error('file insert returned no row');
  return row.id;
}

export async function findFileInfo(id: string) {
  const { ownerId, name, contentType, isPrivate } = files;
  const [row] = await db.select({ ownerId, name, contentType, isPrivate }).from(files).where(eq(files.id, id)).limit(1);
  return row ?? null;
}

export async function readFileData(id: string): Promise<Buffer | null> {
  const [row] = await db.select({ data: sql<string>`encode(${files.data}, 'base64')` }).from(files).where(eq(files.id, id)).limit(1);
  return row ? Buffer.from(row.data, 'base64') : null;
}

/** Deletes uploads that no article, job or application uses. */
export async function deleteUnusedFiles(scope: { before: Date } | { privateOwner: string }): Promise<number> {
  const which =
    'before' in scope
      ? sql`${files.createdAt} < ${scope.before.toISOString()}::timestamptz`
      : and(eq(files.ownerId, scope.privateOwner), eq(files.isPrivate, true));
  const unused = sql`not exists (select 1 from ${jobApplications} a where a.resume_id = ${files}.id)
    and not exists (select 1 from ${articles} a where a.attachment_id = ${files}.id
      or a.cover_image_url = '/files/' || ${files}.id::text or a.content::text like '%/files/' || ${files}.id::text || '%')
    and not exists (select 1 from ${jobs} j where j.attachment_id = ${files}.id
      or j.content::text like '%/files/' || ${files}.id::text || '%')
    and not exists (select 1 from ${broadcasts} b where b.image_url = '/files/' || ${files}.id::text)
    and not exists (select 1 from ${banks} k where k.logo_url = '/files/' || ${files}.id::text)`;
  return (await db.delete(files).where(and(which, unused)).returning({ id: files.id })).length;
}
