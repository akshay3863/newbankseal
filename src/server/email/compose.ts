import 'server-only';

import { siteConfig } from '@/lib/site-config';

const ENTITIES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const escapeHtml = (value: string) => value.replace(/[&<>"']/g, (char) => ENTITIES[char] ?? char);

export interface EmailContent {
  fullName: string;
  intro: string;
  /** Auctions, for reminders and digests. */
  items?: ReadonlyArray<{ title: string; detail: string; url: string }>;
  action: { label: string; url: string };
  outro: string;
  /** Opt-in mail only: where the reader can stop it. */
  unsubscribePage?: string;
}

/**
 * Both versions of an email from one description. Every value is escaped: names and titles
 * are typed by people. Plain markup and no images, so it reads the same in any mail client
 * and nothing reports when it was opened.
 */
export function composeBody({ fullName, intro, items = [], action, outro, unsubscribePage }: EmailContent): {
  text: string;
  html: string;
} {
  const link = (url: string, label: string) => `<a href="${escapeHtml(url)}">${escapeHtml(label)}</a>`;
  const stop = 'Stop these emails';

  return {
    text: [
      `Hello ${fullName},`,
      intro,
      ...items.map((item) => `${item.title}\n${item.detail}\n${item.url}`),
      `${action.label}: ${action.url}`,
      outro,
      siteConfig.name,
      ...(unsubscribePage ? [`${stop}: ${unsubscribePage}`] : []),
    ].join('\n\n'),
    html: [
      `<p>${escapeHtml(`Hello ${fullName},`)}</p>`,
      `<p>${escapeHtml(intro)}</p>`,
      ...(items.length > 0
        ? [`<ul>${items.map((item) => `<li>${link(item.url, item.title)}<br>${escapeHtml(item.detail)}</li>`).join('')}</ul>`]
        : []),
      `<p>${link(action.url, action.label)}</p>`,
      `<p>${escapeHtml(outro)}</p>`,
      `<p>${escapeHtml(siteConfig.name)}</p>`,
      ...(unsubscribePage ? [`<p><small>${link(unsubscribePage, stop)}</small></p>`] : []),
    ].join('\n'),
  };
}
