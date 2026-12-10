import { catalogIdParamSchema, updateBankSchema } from '@/lib/validation/admin-catalog';
import { defineRoute } from '@/server/api/route-handler';
import { RATE_LIMITS } from '@/server/security/rate-limit';
import { deleteBank, updateBank } from '@/server/services/admin/catalog-admin-service';

export const PATCH = defineRoute(
  { permission: 'bank:manage', params: catalogIdParamSchema, schema: updateBankSchema, rateLimit: RATE_LIMITS.adminWrite },
  async ({ params, body, session, requestContext, respond }) =>
    respond.ok(await updateBank(session, params.id, body, requestContext)),
);

export const DELETE = defineRoute(
  { permission: 'bank:manage', params: catalogIdParamSchema, rateLimit: RATE_LIMITS.adminWrite },
  async ({ params, session, requestContext, respond }) => {
    await deleteBank(session, params.id, requestContext);
    return respond.noContent();
  },
);

export const dynamic = 'force-dynamic';
