import 'server-only';

import type { BroadcastLink } from '@/domain/broadcast';
import { getServerEnv } from '@/lib/env';
import { siteConfig } from '@/lib/site-config';
import type { EmailMessage } from './types';
import { unsubscribeLinks } from './unsubscribe';

/**
 * The email an admin broadcast sends.
 *
 * Unlike the reminder and digest emails (`compose.ts`) this one is designed: a logo, a
 * picture and a button. It is built the way mail has to be — tables and inline styles,
 * 600px wide — because Gmail and Outlook drop `<style>` blocks, CSS variables, flexbox and
 * grid. Every value typed by the admin is escaped.
 */

export interface BroadcastContent {
  kind: 'announcement' | 'service';
  title: string;
  body: string;
  /** `/files/<id>`, or null for no picture. */
  imageUrl: string | null;
  links: readonly BroadcastLink[];
}

export interface BroadcastRecipient {
  userId: string;
  email: string;
  fullName: string;
}

/**
 * Mail clients cannot read `@theme`, so the palette is restated here. These are the
 * values of `--color-brand-600`, `--color-ink-*` and `--color-ink-50` in `globals.css`:
 * change them together.
 */
const COLOR = {
  brand: '#1570ef',
  heading: '#111318',
  text: '#374151',
  muted: '#6b7280',
  page: '#f0f2f5',
  card: '#ffffff',
  rule: '#e5e7eb',
} as const;

const FONT = "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";

const ENTITIES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const escapeHtml = (value: string) => value.replace(/[&<>"']/g, (char) => ENTITIES[char] ?? char);

/** A path on this site, made absolute for a mail client; an `https://` address unchanged. */
export function absoluteUrl(url: string): string {
  return new URL(url, getServerEnv().APP_URL).toString();
}

export const BRAND_LOGO_PATH = '/brand/email-logo.png';

/** `/files/<id>` as `/email-images/<id>`: the same picture, at an address mail clients may load. */
export const emailImagePath = (imageUrl: string) => imageUrl.replace(/^\/files\//, '/email-images/');
export const BRAND_ICON_PATH = '/brand/notification-icon.png';

/** Paragraphs as typed: a blank line starts a new one, a single line break stays one. */
function paragraphs(body: string): string[] {
  return body
    .replace(/\r\n?/g, '\n')
    .split(/\n{2,}/)
    .map((part) => part.trim())
    .filter(Boolean);
}

export async function broadcastEmail(
  to: BroadcastRecipient,
  content: BroadcastContent,
): Promise<EmailMessage> {
  const firstName = to.fullName.trim().split(/\s+/)[0] || 'there';
  const parts = paragraphs(content.body);
  const [button, ...more] = content.links.map((link) => ({ label: link.label, url: absoluteUrl(link.url) }));
  const stop = content.kind === 'announcement' ? await unsubscribeLinks(to.userId, 'announcements') : null;
  const why =
    content.kind === 'announcement'
      ? `You are receiving this because you asked for news from ${siteConfig.name}.`
      : `This is a service notice. It is sent to everyone with a ${siteConfig.name} account.`;
  const settings = absoluteUrl('/account/notifications');

  const text = [
    content.title,
    `Hello ${firstName},`,
    ...parts,
    ...(button ? [`${button.label}: ${button.url}`] : []),
    ...more.map((link) => `${link.label}: ${link.url}`),
    '—',
    siteConfig.name,
    why,
    stop ? `Stop these emails: ${stop.page}` : `Email settings: ${settings}`,
  ].join('\n\n');

  const html = renderHtml({
    title: content.title,
    greeting: `Hello ${firstName},`,
    parts,
    image: content.imageUrl ? absoluteUrl(emailImagePath(content.imageUrl)) : null,
    button: button ?? null,
    more,
    why,
    footerLink: stop ? { label: 'Unsubscribe', url: stop.page } : { label: 'Email settings', url: settings },
  });

  const base = { to: to.email, subject: content.title, text, html };
  return stop
    ? { ...base, category: 'announcement', unsubscribeUrl: stop.oneClick }
    : { ...base, category: 'transactional' };
}

interface Layout {
  title: string;
  greeting: string;
  parts: string[];
  image: string | null;
  button: { label: string; url: string } | null;
  more: Array<{ label: string; url: string }>;
  why: string;
  footerLink: { label: string; url: string };
}

function renderHtml(layout: Layout): string {
  const e = escapeHtml;
  const logo = absoluteUrl(BRAND_LOGO_PATH);
  const home = absoluteUrl('/');
  // Shown by most inboxes beside the subject, before the email is opened.
  const preheader = layout.parts[0]?.slice(0, 140) ?? '';
  const paragraph = (value: string) =>
    `<p style="margin:0 0 16px;font:400 15px/1.6 ${FONT};color:${COLOR.text};">${e(value).replace(/\n/g, '<br>')}</p>`;

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light">
<title>${e(layout.title)}</title>
</head>
<body style="margin:0;padding:0;background:${COLOR.page};">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">${e(preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${COLOR.page};">
<tr><td align="center" style="padding:24px 12px;">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px;background:${COLOR.card};border-radius:12px;overflow:hidden;">
<tr><td style="padding:24px 32px;border-bottom:1px solid ${COLOR.rule};">
<a href="${e(home)}"><img src="${e(logo)}" width="156" height="48" alt="${e(siteConfig.name)}" style="display:block;border:0;width:156px;height:48px;"></a>
</td></tr>
${
  layout.image
    ? `<tr><td><img src="${e(layout.image)}" width="600" alt="" style="display:block;border:0;width:100%;max-width:600px;height:auto;"></td></tr>`
    : ''
}
<tr><td style="padding:32px 32px 8px;">
<h1 style="margin:0 0 20px;font:700 24px/1.3 ${FONT};color:${COLOR.heading};">${e(layout.title)}</h1>
${paragraph(layout.greeting)}
${layout.parts.map(paragraph).join('\n')}
</td></tr>
${
  layout.button
    ? `<tr><td style="padding:8px 32px 24px;">
<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
<td style="border-radius:8px;background:${COLOR.brand};">
<a href="${e(layout.button.url)}" style="display:inline-block;padding:13px 24px;font:600 15px/1 ${FONT};color:#ffffff;text-decoration:none;border-radius:8px;">${e(layout.button.label)}</a>
</td></tr></table>
</td></tr>`
    : ''
}
${
  layout.more.length > 0
    ? `<tr><td style="padding:0 32px 24px;">${layout.more
        .map(
          (link) =>
            `<p style="margin:0 0 8px;font:400 15px/1.5 ${FONT};"><a href="${e(link.url)}" style="color:${COLOR.brand};text-decoration:underline;">${e(link.label)}</a></p>`,
        )
        .join('')}</td></tr>`
    : ''
}
<tr><td style="padding:24px 32px 32px;border-top:1px solid ${COLOR.rule};">
<p style="margin:0 0 8px;font:600 13px/1.5 ${FONT};color:${COLOR.heading};">${e(siteConfig.name)}</p>
<p style="margin:0 0 8px;font:400 13px/1.5 ${FONT};color:${COLOR.muted};">${e(layout.why)}</p>
<p style="margin:0;font:400 13px/1.5 ${FONT};"><a href="${e(layout.footerLink.url)}" style="color:${COLOR.muted};text-decoration:underline;">${e(layout.footerLink.label)}</a></p>
</td></tr>
</table>
</td></tr>
</table>
</body>
</html>`;
}
