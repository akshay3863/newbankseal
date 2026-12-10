import 'server-only';

import type { FileLink } from '@/domain/job';
import { notFound } from '@/lib/errors';
import type { UploadedFile } from '@/server/api/route-handler';
import { hasPermission, requirePermission } from '@/server/auth/rbac';
import type { SessionContext } from '@/server/auth/session';
import * as repo from '@/server/repositories/content-repository';

type Session = SessionContext | null;

/** An image or PDF for an article or job. Anyone with its address can open it. */
export async function storePublicFile(session: Session, file: UploadedFile): Promise<FileLink> {
  requirePermission(session, 'content:manage');
  const id = await repo.insertFile({ ownerId: session.user.id, name: file.name, contentType: file.type, isPrivate: false, data: file.data });
  return { id, name: file.name };
}

/**
 * A bank's logo. Images only, and public like an article's: it is shown on every listing
 * from the bank. Saved into the bank as `/files/<id>`, which is what keeps the purge off it.
 */
export async function storeBankLogo(session: Session, file: UploadedFile): Promise<FileLink> {
  requirePermission(session, 'bank:manage');
  const id = await repo.insertFile({ ownerId: session.user.id, name: file.name, contentType: file.type, isPrivate: false, data: file.data });
  return { id, name: file.name };
}

/**
 * A CV. Replaces any the person uploaded and didn't send, so one account can never hold more
 * than one unused file.
 */
export async function storeResume(session: Session, file: UploadedFile): Promise<FileLink> {
  requirePermission(session, 'job:apply');
  await repo.deleteUnusedFiles({ privateOwner: session.user.id });
  const id = await repo.insertFile({ ownerId: session.user.id, name: file.name, contentType: file.type, isPrivate: true, data: file.data });
  return { id, name: file.name };
}

/** A private file that isn't yours is a 404, the same as one that doesn't exist. */
export async function openFile(session: Session, id: string) {
  const info = await repo.findFileInfo(id);
  const allowed =
    info &&
    (!info.isPrivate ||
      (session !== null && (info.ownerId === session.user.id || hasPermission(session.user.role, 'application:manage'))));
  const data = allowed ? await repo.readFileData(id) : null;
  if (!info || !data) throw notFound();
  return { ...info, data };
}

const UNUSED_AFTER_MS = 24 * 60 * 60_000;

/** Daily: uploads that were never saved into anything, and CVs of deleted accounts. */
export function purgeUnusedFiles(): Promise<number> {
  return repo.deleteUnusedFiles({ before: new Date(Date.now() - UNUSED_AFTER_MS) });
}
