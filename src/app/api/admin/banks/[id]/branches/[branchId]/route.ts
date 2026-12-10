import { branchParamSchema, updateBranchSchema } from '@/lib/validation/admin-catalog';
import { defineRoute } from '@/server/api/route-handler';
import { RATE_LIMITS } from '@/server/security/rate-limit';
import { deleteBranch, updateBranch } from '@/server/services/admin/catalog-admin-service';

export const PATCH = defineRoute(
  { permission: 'bank:manage', params: branchParamSchema, schema: updateBranchSchema, rateLimit: RATE_LIMITS.adminWrite },
  async ({ params, body, session, requestContext, respond }) =>
    respond.ok(await updateBranch(session, params.id, params.branchId, body, requestContext)),
);

export const DELETE = defineRoute(
  { permission: 'bank:manage', params: branchParamSchema, rateLimit: RATE_LIMITS.adminWrite },
  async ({ params, session, requestContext, respond }) => {
    await deleteBranch(session, params.id, params.branchId, requestContext);
    return respond.noContent();
  },
);

export const dynamic = 'force-dynamic';
