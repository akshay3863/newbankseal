import { PDF_TYPE } from '@/lib/file-types';
import { defineRoute } from '@/server/api/route-handler';
import { RATE_LIMITS } from '@/server/security/rate-limit';
import { storeResume } from '@/server/services/file-service';

export const POST = defineRoute(
  { permission: 'job:apply', upload: { types: [PDF_TYPE] }, rateLimit: RATE_LIMITS.resumeUpload },
  async ({ file, session, respond }) => respond.ok(await storeResume(session, file!), { status: 201 }),
);

export const dynamic = 'force-dynamic';
