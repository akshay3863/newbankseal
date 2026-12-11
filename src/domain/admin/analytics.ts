/**
 * What the admin's analytics page shows. Aggregates from Google Analytics only: GA is
 * never sent who a visitor is (`src/lib/analytics.ts`), so nothing here can name one.
 */

export const ANALYTICS_RANGES = ['7d', '28d', '90d'] as const;
export type AnalyticsRange = (typeof ANALYTICS_RANGES)[number];

export const ANALYTICS_RANGE_LABEL: Record<AnalyticsRange, string> = {
  '7d': 'Last 7 days',
  '28d': 'Last 28 days',
  '90d': 'Last 90 days',
};

export const ANALYTICS_RANGE_DAYS: Record<AnalyticsRange, number> = { '7d': 7, '28d': 28, '90d': 90 };

/**
 * One report. Each is fetched on its own, so one that GA cannot answer — most often a
 * custom dimension nobody has registered yet — leaves the rest of the page standing.
 */
export type Section<T> =
  | { state: 'ok'; data: T }
  /** GA rejected the report: name the custom dimension the admin must register. */
  | { state: 'needs_dimension'; dimension: string; scope: 'event' | 'user' }
  | { state: 'unavailable' };

export interface Totals {
  activeUsers: number;
  newUsers: number;
  sessions: number;
  pageViews: number;
  /** Seconds the page was in the foreground, summed over everyone. */
  engagementSeconds: number;
  /** 0–1. */
  engagementRate: number;
  averageSessionSeconds: number;
}

export interface DailyPoint {
  /** `YYYY-MM-DD`, in the property's time zone. */
  date: string;
  activeUsers: number;
  pageViews: number;
}

export interface PageRow {
  path: string;
  views: number;
  users: number;
  /** Average engagement time per visitor, as GA defines it. */
  averageSeconds: number;
}

export interface EventRow {
  name: string;
  count: number;
  users: number;
}

export interface CountRow {
  label: string;
  count: number;
}

export interface ListingActivityRow {
  /** The listing's public slug. */
  listing: string;
  views: number;
  saves: number;
  shares: number;
  noticeOpens: number;
  questions: number;
}

export interface VisitorTypeRow {
  type: 'member' | 'guest' | 'unknown';
  users: number;
  sessions: number;
  pageViews: number;
  engagementSeconds: number;
}

export interface AnalyticsReport {
  range: AnalyticsRange;
  /** True when the figures are generated, not read from GA (the demo site only). */
  sample: boolean;
  generatedAt: string;
  realtimeUsers: Section<number>;
  totals: Section<Totals>;
  daily: Section<DailyPoint[]>;
  visitorTypes: Section<VisitorTypeRow[]>;
  pages: Section<PageRow[]>;
  events: Section<EventRow[]>;
  clicks: Section<CountRow[]>;
  listings: Section<ListingActivityRow[]>;
  shareMethods: Section<CountRow[]>;
  downloads: Section<CountRow[]>;
  channels: Section<CountRow[]>;
  devices: Section<CountRow[]>;
  cities: Section<CountRow[]>;
}

export type AnalyticsOverview =
  /** `problem`: the service account is set but could not find the property, and why. */
  | { configured: false; problem?: string }
  | { configured: true; report: AnalyticsReport };

/** How each event the site sends reads in the admin. Unknown names fall back to their own. */
export const EVENT_LABEL: Record<string, string> = {
  page_view: 'Page viewed',
  session_start: 'Visit started',
  first_visit: 'First visit',
  user_engagement: 'Engaged with a page',
  scroll: 'Scrolled to the end of a page',
  click: 'Outbound link (GA)',
  file_download: 'Downloaded a file',
  view_property: 'Viewed a listing',
  save_property: 'Saved a listing',
  unsave_property: 'Removed a saved listing',
  share: 'Shared a listing',
  source_notice_click: "Opened the bank's notice",
  unlock_prompt_click: 'Clicked "Sign in to view"',
  ask_question: 'Asked about a listing',
  search: 'Searched',
  filter_apply: 'Filtered listings',
  register: 'Created an account',
  login: 'Signed in',
  sign_out: 'Signed out',
  alert_opt_in: 'Turned on email alerts',
  contact_submit: 'Sent a contact message',
  job_apply: 'Applied for a job',
  ui_click: 'Clicked a button or link',
};

export const SHARE_METHOD_LABEL: Record<string, string> = {
  native: "Device's share sheet",
  copy_link: 'Copied the link',
  whatsapp: 'WhatsApp',
  facebook: 'Facebook',
  x: 'X (Twitter)',
  email: 'Email',
};

export const FILE_KIND_LABEL: Record<string, string> = {
  job_attachment: 'Job description',
  article_attachment: 'Article attachment',
};
