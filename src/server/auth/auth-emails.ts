import 'server-only';

import { getServerEnv } from '@/lib/env';
import { siteConfig } from '@/lib/site-config';
import type { EmailMessage } from '@/server/email';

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

const ENTITIES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const escapeHtml = (value: string) => value.replace(/[&<>"']/g, (char) => ENTITIES[char] ?? char);

function compose(input: {
  to: string;
  fullName: string;
  subject: string;
  intro: string;
  action: string;
  link: string;
  outro: string;
}): EmailMessage {
  const greeting = `Hello ${input.fullName},`;
  return {
    category: 'transactional',
    to: input.to,
    subject: input.subject,
    text: [greeting, input.intro, `${input.action}: ${input.link}`, input.outro, siteConfig.name].join('\n\n'),
    html: [
      `<p>${escapeHtml(greeting)}</p>`,
      `<p>${escapeHtml(input.intro)}</p>`,
      `<p><a href="${escapeHtml(input.link)}">${escapeHtml(input.action)}</a></p>`,
      `<p>${escapeHtml(input.outro)}</p>`,
      `<p>${escapeHtml(siteConfig.name)}</p>`,
    ].join('\n'),
  };
}

interface Recipient {
  email: string;
  fullName: string;
}

export function verificationEmail(user: Recipient, token: string): EmailMessage {
  return compose({
    to: user.email,
    fullName: user.fullName,
    subject: `Confirm your email for ${siteConfig.name}`,
    intro: `Confirm this address to finish setting up your ${siteConfig.name} account.`,
    action: 'Confirm my email',
    link: linkTo('/verify-email', token),
    outro: 'The link works once and expires in 24 hours. If you did not create this account, you can ignore this email.',
  });
}

export function passwordResetEmail(user: Recipient, token: string): EmailMessage {
  return compose({
    to: user.email,
    fullName: user.fullName,
    subject: `Reset your ${siteConfig.name} password`,
    intro: 'We received a request to reset your password.',
    action: 'Choose a new password',
    link: linkTo('/reset-password', token),
    outro:
      'The link works once and expires in 30 minutes. If you did not ask for this, you can ignore this email and your password will stay the same.',
  });
}
