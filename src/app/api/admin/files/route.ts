import { IMAGE_TYPES, PDF_TYPE } from '@/lib/file-types';
import { defineRoute } from '@/server/api/route-handler';
import { RATE_LIMITS } from '@/server/security/rate-limit';
import { storePublicFile } from '@/server/services/file-service';

export const POST = defineRoute(
  { permission: 'content:manage', upload: { types: [...IMAGE_TYPES, PDF_TYPE] }, rateLimit: RATE_LIMITS.mediaSign },
  async ({ file, session, respond }) => respond.ok(await storePublicFile(session, file!), { status: 201 }),
);

export const dynamic = 'force-dynamic';
