import 'server-only';

import type { AdminUserRow } from '@/domain/admin/user';
import type { PaginatedResult } from '@/domain/api';
import type { AdminUserQuery } from '@/lib/validation/admin-user';
import { requirePermission } from '@/server/auth/rbac';
import type { SessionContext } from '@/server/auth/session';
import { findAdminUsers } from '@/server/repositories/admin-user-repository';

/**
 * `/admin/users` (04). Read-only by design: no MVP screen changes a role (ADR D3), and
 * there is no password view or impersonation. Suspension (`user:suspend`) belongs with
 * Auth's session revocation and is not offered here.
 */
export async function listAdminUsers(
  session: SessionContext | null,
  query: AdminUserQuery,
): Promise<PaginatedResult<AdminUserRow>> {
  requirePermission(session, 'user:read_any');
  return findAdminUsers(query);
}
