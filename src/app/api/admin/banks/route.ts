import { createBankSchema } from '@/lib/validation/admin-catalog';
import { defineRoute } from '@/server/api/route-handler';
import { RATE_LIMITS } from '@/server/security/rate-limit';
import { createBank, listAdminBanks } from '@/server/services/admin/catalog-admin-service';

export const GET = defineRoute({ permission: 'bank:manage' }, async ({ session, respond }) =>
  respond.ok(await listAdminBanks(session)),
);

export const POST = defineRoute(
  { permission: 'bank:manage', schema: createBankSchema, rateLimit: RATE_LIMITS.adminWrite },
  async ({ body, session, requestContext, respond }) =>
    respond.ok(await createBank(session, body, requestContext), { status: 201 }),
);

export const dynamic = 'force-dynamic';
