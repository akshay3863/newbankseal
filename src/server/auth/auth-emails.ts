import 'server-only';

import { getServerEnv } from '@/lib/env';
import { siteConfig } from '@/lib/site-config';
import type { EmailMessage } from '@/server/email';
import { composeBody } from '@/server/email/compose';

/**
 * The emails Auth sends. Transactional: always sent, no unsubscribe link (ADR D16).
 *
 * The token travels in the link's fragment (`#token=`). Browsers never send a fragment to
 * a server, so it stays out of access logs, analytics page URLs and `Referer` headers. The
 * page also waits for a button press before using it: mail scanners open links, and a
 * link that acted on GET would be spent before its owner saw it.
 */
function linkTo(path: '/verify-email' | '/reset-password', token: string): string {
  const url = new URL(path, getServerEnv().APP_URL);
  url.hash = `token=${token}`;
  return url.toString();
}

interface Recipient {
  email: string;
  fullName: string;
}

export function verificationEmail(user: Recipient, token: string): EmailMessage {
  return {
    category: 'transactional',
    to: user.email,
    subject: `Confirm your email for ${siteConfig.name}`,
    ...composeBody({
      fullName: user.fullName,
      intro: `Confirm this address to finish setting up your ${siteConfig.name} account.`,
      action: { label: 'Confirm my email', url: linkTo('/verify-email', token) },
      outro: 'The link works once and expires in 24 hours. If you did not create this account, you can ignore this email.',
    }),
  };
}

export function passwordResetEmail(user: Recipient, token: string): EmailMessage {
  return {
    category: 'transactional',
    to: user.email,
    subject: `Reset your ${siteConfig.name} password`,
    ...composeBody({
      fullName: user.fullName,
      intro: 'We received a request to reset your password.',
      action: { label: 'Choose a new password', url: linkTo('/reset-password', token) },
      outro:
        'The link works once and expires in 30 minutes. If you did not ask for this, you can ignore this email and your password will stay the same.',
    }),
  };
}
