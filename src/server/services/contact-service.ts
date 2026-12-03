import 'server-only';

import type { ContactInput } from '@/lib/validation/content';
import type { SessionContext } from '@/server/auth/session';
import { insertMessage } from '@/server/repositories/message-repository';
import type { RequestContext } from '@/server/security/request-context';
import { recordAudit } from './audit-service';

/** Open to everyone, signed in or not. */
export async function sendMessage(session: SessionContext | null, input: ContactInput, context: RequestContext): Promise<void> {
  const userId = session?.user.id ?? null;
  const id = await insertMessage({ ...input, userId });
  await recordAudit({ action: 'enquiry.created', actorUserId: userId, entityType: 'enquiry', entityId: id, context });
}
