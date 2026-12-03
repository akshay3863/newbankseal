import 'server-only';

import type { AdminApplication, AdminArticle, AdminArticleRow, AdminJob, AdminJobRow } from '@/domain/admin/content';
import type { PaginatedResult } from '@/domain/api';
import { toPlainText } from '@/domain/rich-text';
import { unwrapDatabaseError } from '@/lib/database-error';
import { conflict, notFound, validationFailed } from '@/lib/errors';
import { istInputToUtc } from '@/lib/validation/admin-listing';
import type { ApplicationQuery, ArticleInput, JobInput, UpdateApplicationInput } from '@/lib/validation/content';
import { requirePermission } from '@/server/auth/rbac';
import type { SessionContext } from '@/server/auth/session';
import * as repo from '@/server/repositories/content-repository';
import { auditAdmin, invalidatePublicCache, toSlug, type AdminContext } from './shared';

/** Writing articles and jobs, and answering job applications. */

type Session = SessionContext | null;
const WORDS_PER_MINUTE = 200;

/** The address asked for, or one made from the title. Two of the same title get a number. */
async function chooseSlug(kind: 'article' | 'job', title: string, asked: string | null, id: string | null): Promise<string> {
  if (asked) {
    if (await repo.slugTaken(kind, asked, id)) throw validationFailed({ slug: ['That address is already in use'] });
    return asked;
  }
  const base = toSlug(title).slice(0, 180) || kind;
  for (let n = 1; ; n += 1) {
    const slug = n === 1 ? base : `${base}-${n}`;
    if (!(await repo.slugTaken(kind, slug, id))) return slug;
  }
}

/** Shared by both. Publishing keeps the first date; unpublishing clears it. */
async function pageColumns(
  kind: 'article' | 'job',
  input: ArticleInput | JobInput,
  current: { id: string; slug: string; publishedAt: string | null } | null,
) {
  const now = new Date();
  return {
    title: input.title,
    content: input.content,
    attachmentId: input.attachmentId,
    seoTitle: input.seoTitle,
    seoDescription: input.seoDescription,
    // A published address may be bookmarked or in search results, so it no longer changes.
    slug: current?.publishedAt ? current.slug : await chooseSlug(kind, input.title, input.slug, current?.id ?? null),
    publishedAt: input.publish ? (current?.publishedAt ? new Date(current.publishedAt) : now) : null,
    updatedAt: now,
  };
}

// --- Articles ---------------------------------------------------------------------------

export async function listArticles(session: Session, page: number): Promise<PaginatedResult<AdminArticleRow>> {
  requirePermission(session, 'content:manage');
  return repo.findAdminArticles(page);
}

export async function getAdminArticle(session: Session, id: string): Promise<AdminArticle> {
  requirePermission(session, 'content:manage');
  const article = await repo.findAdminArticle(id);
  if (!article) throw notFound();
  return article;
}

export async function saveArticle(session: Session, id: string | null, input: ArticleInput, context?: AdminContext): Promise<{ id: string }> {
  requirePermission(session, 'content:manage');
  const current = id ? await getAdminArticle(session, id) : null;
  const words = toPlainText(input.content).split(/\s+/).length;
  const saved = await repo.saveArticle(id, {
    ...(await pageColumns('article', input, current)),
    // Part of the address, so fixed while published, like the slug.
    kind: current?.publishedAt ? current.kind : input.kind,
    excerpt: input.excerpt,
    coverImageUrl: input.coverImageUrl,
    readMinutes: Math.max(1, Math.round(words / WORDS_PER_MINUTE)),
  });
  if (!saved) throw notFound();
  await auditAdmin(session, 'article.saved', { type: 'article', id: saved }, context, { published: input.publish });
  invalidatePublicCache('articles');
  return { id: saved };
}

export async function deleteArticle(session: Session, id: string, context?: AdminContext): Promise<void> {
  requirePermission(session, 'content:manage');
  if (!(await repo.deleteArticle(id))) throw notFound();
  await auditAdmin(session, 'article.deleted', { type: 'article', id }, context);
  invalidatePublicCache('articles');
}

// --- Jobs -------------------------------------------------------------------------------

export async function listJobs(session: Session, page: number): Promise<PaginatedResult<AdminJobRow>> {
  requirePermission(session, 'content:manage');
  return repo.findAdminJobs(page);
}

export async function getAdminJob(session: Session, id: string): Promise<AdminJob> {
  requirePermission(session, 'content:manage');
  const job = await repo.findAdminJob(id);
  if (!job) throw notFound();
  return job;
}

export async function saveJob(session: Session, id: string | null, input: JobInput, context?: AdminContext): Promise<{ id: string }> {
  requirePermission(session, 'content:manage');
  const current = id ? await getAdminJob(session, id) : null;
  const paise = (rupees: number | null) => (rupees === null ? null : BigInt(rupees) * 100n);
  const saved = await repo.saveJob(id, {
    ...(await pageColumns('job', input, current)),
    summary: input.summary,
    city: input.city,
    state: input.state,
    employmentType: input.employmentType,
    workplace: input.workplace,
    salaryMinPaise: paise(input.salaryMinInr),
    salaryMaxPaise: paise(input.salaryMaxInr),
    // Through the end of that day in India.
    closesAt: input.closesOn ? istInputToUtc(`${input.closesOn}T23:59`) : null,
  });
  if (!saved) throw notFound();
  await auditAdmin(session, 'job.saved', { type: 'job', id: saved }, context, { published: input.publish });
  invalidatePublicCache('articles');
  return { id: saved };
}

export async function deleteJob(session: Session, id: string, context?: AdminContext): Promise<void> {
  requirePermission(session, 'content:manage');
  const deleted = await repo.deleteJob(id).catch((error: unknown) => {
    // The database keeps a job while people's applications refer to it.
    if ((unwrapDatabaseError(error) as { code?: string }).code === '23503') {
      throw conflict('People have applied for this job. Unpublish it instead.');
    }
    throw error;
  });
  if (!deleted) throw notFound();
  await auditAdmin(session, 'job.deleted', { type: 'job', id }, context);
  invalidatePublicCache('articles');
}

// --- Applications -----------------------------------------------------------------------

export async function listApplications(session: Session, query: ApplicationQuery): Promise<PaginatedResult<AdminApplication>> {
  requirePermission(session, 'application:manage');
  return repo.findApplications(query);
}

export async function answerApplication(session: Session, id: string, input: UpdateApplicationInput, context?: AdminContext): Promise<void> {
  requirePermission(session, 'application:manage');
  if (!(await repo.updateApplication(id, input))) throw notFound();
  // The note is about a person, so only the status is recorded.
  await auditAdmin(session, 'application.updated', { type: 'application', id }, context, { status: input.status });
}
