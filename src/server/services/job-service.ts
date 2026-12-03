import 'server-only';

import type { JobCard, JobDetail, MyApplication } from '@/domain/job';
import { conflict, notFound, validationFailed } from '@/lib/errors';
import type { ApplyInput } from '@/lib/validation/content';
import { requirePermission } from '@/server/auth/rbac';
import type { SessionContext } from '@/server/auth/session';
import * as repo from '@/server/repositories/content-repository';
import type { RequestContext } from '@/server/security/request-context';
import { recordAudit } from './audit-service';

/** Jobs at the company, and applying to them. */

export function getOpenJobs(): Promise<JobCard[]> {
  return repo.findOpenJobs();
}

export function getJob(slug: string): Promise<JobDetail | null> {
  return repo.findJob(slug);
}

export async function getMyApplications(session: SessionContext | null): Promise<MyApplication[]> {
  requirePermission(session, 'job:apply');
  return repo.findMyApplications(session.user.id);
}

/** Once per job. The email is the account's own, so nobody can apply as someone else. */
export async function applyToJob(session: SessionContext | null, slug: string, input: ApplyInput, context: RequestContext): Promise<void> {
  requirePermission(session, 'job:apply');
  const job = await repo.findJob(slug);
  if (!job) throw notFound();
  if (!job.isOpen) throw conflict('Applications for this job have closed.');

  const resume = await repo.findFileInfo(input.resumeId);
  if (!resume?.isPrivate || resume.ownerId !== session.user.id) throw validationFailed({ resumeId: ['Add your CV again'] });

  const id = await repo.insertApplication({ ...input, jobId: job.id, userId: session.user.id, email: session.user.email });
  if (!id) throw conflict('You have already applied for this job.');
  await recordAudit({ action: 'application.submitted', actorUserId: session.user.id, entityType: 'job', entityId: job.id, context });
}
