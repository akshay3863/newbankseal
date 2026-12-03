import 'server-only';

import { getEmailConfig } from '@/lib/env';
import { isSuppressed } from '@/server/repositories/notification-repository';
import { createConsoleEmailProvider } from './console-provider';
import { createSesEmailProvider } from './ses-provider';
import type { EmailMessage, EmailProvider, EmailSendResult } from './types';

export type { EmailCategory, EmailMessage, EmailProvider, EmailSendResult } from './types';

let testOverride: EmailProvider | null = null;

/**
 * The configured provider. Resolved per call, so a configuration error surfaces when
 * mail is actually sent rather than when some unrelated module imports this one.
 */
export function getEmailProvider(): EmailProvider {
  if (testOverride) return testOverride;

  const config = getEmailConfig();
  if (config.provider === 'ses') return createSesEmailProvider(config);
  return createConsoleEmailProvider({ includeBody: process.env.NODE_ENV === 'development' });
}

/**
 * Send one email. Everything goes through here: an address that bounced or complained gets
 * nothing more, transactional mail included, because continuing costs the domain its
 * standing with every mail provider. Returns null when that stopped it.
 */
export async function sendEmail(message: EmailMessage): Promise<EmailSendResult | null> {
  if (await isSuppressed(message.to)) return null;
  return getEmailProvider().send(message);
}

/** Tests only: send through `provider` (e.g. a memory provider); `null` restores the default. */
export function setEmailProviderForTests(provider: EmailProvider | null): void {
  if (process.env.NODE_ENV !== 'test') {
    throw new Error('setEmailProviderForTests() may only be called from tests.');
  }
  testOverride = provider;
}
