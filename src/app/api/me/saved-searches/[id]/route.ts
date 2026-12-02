import { updateSavedSearchSchema, uuidParamSchema } from '@/lib/validation/account';
import { defineRoute } from '@/server/api/route-handler';
import { RATE_LIMITS } from '@/server/security/rate-limit';
import { deleteSavedSearch, updateSavedSearch } from '@/server/services/account-service';

/** Edit one of the caller's saved searches. Another user's id is a 404, not a 403. */
export const PATCH = defineRoute(
  {
    permission: 'saved_search:manage',
    params: uuidParamSchema,
    schema: updateSavedSearchSchema,
    rateLimit: RATE_LIMITS.accountWrite,
  },
  async ({ params, body, session, respond }) => respond.ok(await updateSavedSearch(session, params.id, body)),
);

export const DELETE = defineRoute(
  { permission: 'saved_search:manage', params: uuidParamSchema, rateLimit: RATE_LIMITS.accountWrite },
  async ({ params, session, respond }) => {
    await deleteSavedSearch(session, params.id);
    return respond.noContent();
  },
);

export const dynamic = 'force-dynamic';
