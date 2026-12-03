import { catalogIdParamSchema, updateCitySchema } from '@/lib/validation/admin-catalog';
import { defineRoute } from '@/server/api/route-handler';
import { RATE_LIMITS } from '@/server/security/rate-limit';
import { updateCity } from '@/server/services/admin/catalog-admin-service';

export const PATCH = defineRoute(
  { permission: 'location:manage', params: catalogIdParamSchema, schema: updateCitySchema, rateLimit: RATE_LIMITS.adminWrite },
  async ({ params, body, session, requestContext, respond }) =>
    respond.ok(await updateCity(session, params.id, body, requestContext)),
);

export const dynamic = 'force-dynamic';
