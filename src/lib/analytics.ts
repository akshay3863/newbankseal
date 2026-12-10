/**
 * What the site reports to Google Analytics, and the one way to report it.
 *
 * Names and counts only: never an email, a name, a phone number or a search's text. A
 * listing is identified by its public slug, which is already in the page's URL.
 *
 * The list is closed on purpose. Server-rendered links report a click through
 * `data-track="<event>"` (see `analytics.tsx`), and an attribute is just a string: an
 * event that is not listed here is dropped rather than sent.
 */
export const ANALYTICS_EVENTS = [
  // 07's original set.
  'view_property',
  'search',
  'filter_apply',
  'save_property',
  'register',
  'alert_opt_in',
  'source_notice_click',
  // What a visitor does with a listing.
  'unsave_property',
  'share',
  'file_download',
  'unlock_prompt_click',
  'ask_question',
  // Accounts and forms.
  'login',
  'sign_out',
  'contact_submit',
  'job_apply',
  // Every button and link, labelled. Feeds "what gets clicked" in the admin.
  'ui_click',
] as const;

export type AnalyticsEvent = (typeof ANALYTICS_EVENTS)[number];

/**
 * The parameters an event may carry. Anything else is dropped before it leaves the
 * browser, so a careless `data-track-*` attribute cannot become a leak.
 *
 * Each one the admin reports on is registered in GA as an event-scoped custom
 * dimension of the same name (docs/deployment/README.md).
 */
export const ANALYTICS_PARAMS = [
  'listing',
  'method',
  'file_kind',
  'element_label',
  'element_type',
  'link_type',
  'link_path',
] as const;

export type AnalyticsParam = (typeof ANALYTICS_PARAMS)[number];
export type AnalyticsParams = Partial<Record<AnalyticsParam, string>>;

const EVENT_SET: ReadonlySet<string> = new Set(ANALYTICS_EVENTS);
const PARAM_SET: ReadonlySet<string> = new Set(ANALYTICS_PARAMS);

export function isAnalyticsEvent(value: string | undefined): value is AnalyticsEvent {
  return value !== undefined && EVENT_SET.has(value);
}

/** GA truncates at 100 characters; we stop well short, since a label is read in a table. */
const MAX_VALUE_LENGTH = 80;

/**
 * Makes a value safe to send. Visible text is the risk: a button can show someone's
 * name, and a card can show a phone number or an email. Anything shaped like either is
 * replaced outright rather than partly masked.
 */
export function sanitizeAnalyticsValue(value: string): string | null {
  const text = value.replace(/\s+/g, ' ').trim();
  if (!text) return null;
  if (text.includes('@') || /\d[\d\s-]{5,}\d/.test(text)) return '(redacted)';
  return text.length > MAX_VALUE_LENGTH ? `${text.slice(0, MAX_VALUE_LENGTH - 1)}…` : text;
}

/** Keeps only listed parameters with a usable value. */
export function cleanAnalyticsParams(params: Record<string, string | undefined>): AnalyticsParams {
  const clean: AnalyticsParams = {};
  for (const [key, raw] of Object.entries(params)) {
    if (!PARAM_SET.has(key) || raw === undefined) continue;
    const value = sanitizeAnalyticsValue(raw);
    if (value) clean[key as AnalyticsParam] = value;
  }
  return clean;
}

/**
 * Set in a browser once a member of staff has used it, and never cleared by signing out.
 * Staff browse the public site signed out to check it; those visits must not be counted
 * as visitors either.
 */
const STAFF_BROWSER_KEY = 'bankseal:analytics-off';

export function isStaffBrowser(): boolean {
  try {
    return localStorage.getItem(STAFF_BROWSER_KEY) === '1';
  } catch {
    return false;
  }
}

/**
 * Stops analytics in this browser, now and on later visits. GA's own `ga-disable-<id>`
 * flag halts a tag that is already loaded; the stored marker keeps it from loading again.
 */
export function markStaffBrowser(measurementId: string | undefined): void {
  try {
    localStorage.setItem(STAFF_BROWSER_KEY, '1');
  } catch {
    // Storage can be blocked; the flag below still covers this page's lifetime.
  }
  if (measurementId) (window as unknown as Record<string, unknown>)[`ga-disable-${measurementId}`] = true;
}

declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
  }
}

/**
 * Does nothing until Google Analytics has been set up and loaded (`analytics.tsx`), and
 * nothing at all for staff, for whom it is never loaded.
 */
export function track(event: AnalyticsEvent, params: AnalyticsParams = {}): void {
  if (typeof window === 'undefined') return;
  window.gtag?.('event', event, cleanAnalyticsParams(params));
}
