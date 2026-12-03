import { contactSchema } from '@/lib/validation/content';
import { defineRoute } from '@/server/api/route-handler';
import { RATE_LIMITS } from '@/server/security/rate-limit';
import { sendMessage } from '@/server/services/contact-service';

export const POST = defineRoute(
  { schema: contactSchema, rateLimit: RATE_LIMITS.enquiry },
  async ({ body, session, requestContext, respond }) => {
    await sendMessage(session, body, requestContext);
    return respond.noContent();
  },
);

export const dynamic = 'force-dynamic';
