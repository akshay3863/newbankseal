import { catalogIdParamSchema, createBranchSchema } from '@/lib/validation/admin-catalog';
import { defineRoute } from '@/server/api/route-handler';
import { RATE_LIMITS } from '@/server/security/rate-limit';
import { createBranch, listAdminBranches } from '@/server/services/admin/catalog-admin-service';

export const GET = defineRoute({ permission: 'bank:manage', params: catalogIdParamSchema }, async ({ params, session, respond }) =>
  respond.ok(await listAdminBranches(session, params.id)),
);

export const POST = defineRoute(
  { permission: 'bank:manage', params: catalogIdParamSchema, schema: createBranchSchema, rateLimit: RATE_LIMITS.adminWrite },
  async ({ params, body, session, requestContext, respond }) =>
    respond.ok(await createBranch(session, params.id, body, requestContext), { status: 201 }),
);

export const dynamic = 'force-dynamic';
