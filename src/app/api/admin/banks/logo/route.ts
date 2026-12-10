import { IMAGE_TYPES } from '@/lib/file-types';
import { defineRoute } from '@/server/api/route-handler';
import { RATE_LIMITS } from '@/server/security/rate-limit';
import { storeBankLogo } from '@/server/services/file-service';

/** A logo, uploaded before the bank form is saved; the form then sends `/files/<id>`. */
export const POST = defineRoute(
  { permission: 'bank:manage', upload: { types: [...IMAGE_TYPES] }, rateLimit: RATE_LIMITS.mediaSign },
  async ({ file, session, respond }) => respond.ok(await storeBankLogo(session, file!), { status: 201 }),
);

export const dynamic = 'force-dynamic';
