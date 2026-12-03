import 'server-only';

import { and, eq, isNull } from 'drizzle-orm';
import { auditLogs, users } from '@/db/schema';
import { withTransaction } from '@/db/transaction';
import { conflict } from '@/lib/errors';
import { SUPER_ADMIN_ROLE } from '@/server/auth/rbac';
import { markEmailVerified, replacePassword } from '@/server/auth/credentials';
import { ALGO_VERSION, hashPassword } from '@/server/security/password';

/**
 * Create the first super admin. The only path to that role (ADR D3): called by
 * `scripts/create-admin.ts`, by someone who already holds the database credentials, and
 * never by a route.
 *
 * An existing account is promoted only together with a new password and the end of its
 * sessions. Anyone can sign up with any address, so whoever holds the old password is not
 * necessarily the person being promoted.
 *
 * Refused once a super admin exists, unless `allowAdditional` says it is deliberate. The
 * audit row is written in the same transaction: here, no record means no admin.
 */
export async function provisionAdmin(input: {
  email: string;
  fullName: string;
  password: string;
  allowAdditional?: boolean;
}): Promise<{ userId: string; outcome: 'created' | 'promoted' }> {
  const passwordHash = await hashPassword(input.password);

  return withTransaction(async (tx) => {
    if (!input.allowAdditional) {
      const [existing] = await tx
        .select({ id: users.id })
        .from(users)
        .where(and(eq(users.role, SUPER_ADMIN_ROLE), isNull(users.deletedAt)))
        .limit(1);
      if (existing) throw conflict('A super admin already exists. Pass --additional to create another.');
    }

    const [account] = await tx
      .select({ id: users.id, deletedAt: users.deletedAt })
      .from(users)
      .where(eq(users.emailNormalized, input.email))
      .limit(1);
    if (account?.deletedAt) throw conflict('That email belongs to a deleted account. Use another address.');

    let userId = account?.id;
    if (userId) {
      await replacePassword(tx, userId, passwordHash);
      await tx.update(users).set({ role: SUPER_ADMIN_ROLE, status: 'active' }).where(eq(users.id, userId));
    } else {
      const [created] = await tx
        .insert(users)
        .values({
          email: input.email,
          emailNormalized: input.email,
          fullName: input.fullName,
          passwordHash,
          passwordAlgoVersion: ALGO_VERSION,
          role: SUPER_ADMIN_ROLE,
          status: 'active',
        })
        .returning({ id: users.id });
      if (!created) throw new Error('admin insert returned no row');
      userId = created.id;
    }
    await markEmailVerified(tx, userId);

    const outcome = account ? ('promoted' as const) : ('created' as const);
    await tx.insert(auditLogs).values({
      action: 'admin.provisioned',
      outcome: 'success',
      entityType: 'user',
      entityId: userId,
      metadata: { outcome },
    });
    return { userId, outcome };
  });
}
