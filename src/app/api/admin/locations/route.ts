import { adminCityQuerySchema, createCitySchema } from '@/lib/validation/admin-catalog';
import { defineRoute } from '@/server/api/route-handler';
import { RATE_LIMITS } from '@/server/security/rate-limit';
import { createCity, listAdminCities } from '@/server/services/admin/catalog-admin-service';

export const GET = defineRoute(
  { permission: 'location:manage', query: adminCityQuerySchema },
  async ({ query, session, respond }) => respond.ok(await listAdminCities(session, query)),
);

export const POST = defineRoute(
  { permission: 'location:manage', schema: createCitySchema, rateLimit: RATE_LIMITS.adminWrite },
  async ({ body, session, requestContext, respond }) =>
    respond.ok(await createCity(session, body, requestContext), { status: 201 }),
);

export const dynamic = 'force-dynamic';
