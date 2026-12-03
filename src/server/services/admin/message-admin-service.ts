import 'server-only';

import type { AdminMessage } from '@/domain/admin/message';
import type { PaginatedResult } from '@/domain/api';
import type { MessageStatus } from '@/domain/message';
import { notFound } from '@/lib/errors';
import type { MessageQuery } from '@/lib/validation/content';
import { requirePermission } from '@/server/auth/rbac';
import type { SessionContext } from '@/server/auth/session';
import { findMessages, updateMessageStatus } from '@/server/repositories/message-repository';
import { auditAdmin, type AdminContext } from './shared';

export async function listMessages(session: SessionContext | null, query: MessageQuery): Promise<PaginatedResult<AdminMessage>> {
  requirePermission(session, 'enquiry:manage');
  return findMessages(query);
}

export async function setMessageStatus(session: SessionContext | null, id: string, status: MessageStatus, context?: AdminContext): Promise<void> {
  requirePermission(session, 'enquiry:manage');
  if (!(await updateMessageStatus(id, status))) throw notFound();
  await auditAdmin(session, 'enquiry.updated', { type: 'enquiry', id }, context, { status });
}
