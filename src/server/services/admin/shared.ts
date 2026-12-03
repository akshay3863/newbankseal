import 'server-only';

import { revalidateTag } from 'next/cache';
import { logger } from '@/lib/logger';
import type { SessionContext } from '@/server/auth/session';
import { recordAudit, type AuditAction, type AuditEntry } from '@/server/services/audit-service';

/** Pieces every admin write service shares. */

export type AdminContext = AuditEntry['context'];

/**
 * Lower-case ASCII words joined by single hyphens — the same rule as the seed's slugify,
 * so a slug made here and one made by the seed for the same name agree.
 */
export function toSlug(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9\s-]/g, '')
    .trim()
    .replace(/[\s-]+/g, '-')
    .replace(/^-|-$/g, '');
}

/** The violated constraint's name when `error` is a Postgres unique violation (23505). */
export function uniqueViolationOn(error: unknown): string | null {
  if (typeof error !== 'object' || error === null) return null;
  const { code, constraint } = error as { code?: unknown; constraint?: unknown };
  return code === '23505' && typeof constraint === 'string' ? constraint : null;
}

/** An admin action, attributed to the session that made it. */
export function auditAdmin(
  session: SessionContext,
  action: AuditAction,
  entity: { type: string; id: string },
  context: AdminContext,
  metadata?: Record<string, unknown>,
): Promise<void> {
  return recordAudit({
    action,
    actorUserId: session.user.id,
    actorRole: session.user.role,
    entityType: entity.type,
    entityId: entity.id,
    metadata,
    context,
  });
}

/**
 * Drop cached public data after a committed write. The homepage is the only cached
 * page today; its entry is tagged `listings` and `catalog` (home-service). Outside a
 * Next request (a script, a test) there is no cache to drop, and the write has already
 * committed, so that is logged, not thrown.
 */
export function invalidatePublicCache(...tags: Array<'listings' | 'catalog'>): void {
  for (const tag of tags) {
    try {
      revalidateTag(tag);
    } catch (error) {
      logger.warn('admin.cache_invalidation_skipped', { tag, error });
    }
  }
}

/** Whether a value changed, treating two equal instants as unchanged. */
export function differs(a: unknown, b: unknown): boolean {
  if (a instanceof Date || b instanceof Date) {
    return (a instanceof Date ? a.getTime() : a) !== (b instanceof Date ? b.getTime() : b);
  }
  return a !== b;
}
