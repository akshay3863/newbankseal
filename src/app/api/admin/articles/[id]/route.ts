import { articleSchema, contentIdSchema } from '@/lib/validation/content';
import { defineRoute } from '@/server/api/route-handler';
import { RATE_LIMITS } from '@/server/security/rate-limit';
import { deleteArticle, saveArticle } from '@/server/services/admin/content-admin-service';

export const PATCH = defineRoute(
  {
    permission: 'content:manage',
    params: contentIdSchema,
    schema: articleSchema,
    maxBodyBytes: 512 * 1024,
    rateLimit: RATE_LIMITS.adminWrite,
  },
  async ({ params, body, session, requestContext, respond }) =>
    respond.ok(await saveArticle(session, params.id, body, requestContext)),
);

export const DELETE = defineRoute(
  { permission: 'content:manage', params: contentIdSchema, rateLimit: RATE_LIMITS.adminWrite },
  async ({ params, session, requestContext, respond }) => {
    await deleteArticle(session, params.id, requestContext);
    return respond.noContent();
  },
);

export const dynamic = 'force-dynamic';
