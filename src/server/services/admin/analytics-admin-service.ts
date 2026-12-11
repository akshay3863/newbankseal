import 'server-only';

import {
  ANALYTICS_RANGE_DAYS,
  type AnalyticsOverview,
  type AnalyticsRange,
  type AnalyticsReport,
  type CountRow,
  type DailyPoint,
  type EventRow,
  type ListingActivityRow,
  type PageRow,
  type Section,
  type Totals,
  type VisitorTypeRow,
} from '@/domain/admin/analytics';
import { getAnalyticsDataConfig, type AnalyticsDataConfig } from '@/lib/env';
import { logger } from '@/lib/logger';
import {
  PropertyLookupError,
  ReportDefinitionError,
  resolvePropertyId,
  runRealtimeReport,
  runReport,
  type ReportRequest,
  type ReportRow,
} from '@/server/analytics/ga-data-client';
import { requirePermission } from '@/server/auth/rbac';
import type { SessionContext } from '@/server/auth/session';
import { findRecentListings } from '@/server/repositories/listing-repository';

/**
 * `/admin/analytics`: Google Analytics, read through the Data API.
 *
 * Staff are never measured (`AnalyticsBoundary`), so every figure here is a visitor's:
 * a signed-in user or a signed-out guest.
 */

/**
 * GA's figures move by the hour, not the second, and the API meters requests per
 * property. Five minutes keeps a busy admin from spending the quota on reloads.
 */
const CACHE_TTL_MS = 5 * 60 * 1000;
/** GA allows ten concurrent requests per property; leave room for anyone else's. */
const CONCURRENCY = 4;

const cache = new Map<AnalyticsRange, { at: number; report: AnalyticsReport }>();

export async function getAnalyticsOverview(session: SessionContext | null, range: AnalyticsRange): Promise<AnalyticsOverview> {
  requirePermission(session, 'analytics:read');

  const config = getAnalyticsDataConfig();
  if (!config) {
    // The demo site has no GA property: it shows the page's shape with made-up figures.
    if (process.env.DEMO_DATABASE === 'true') return { configured: true, report: await sampleReport(range) };
    return { configured: false };
  }

  const cached = cache.get(range);
  if (cached && Date.now() - cached.at < CACHE_TTL_MS) return { configured: true, report: cached.report };

  // Found once, before the dozen reports: if it fails, every one of them would, and the
  // admin needs the one reason rather than a page of "unavailable".
  try {
    await resolvePropertyId(config);
  } catch (error) {
    if (error instanceof PropertyLookupError) return { configured: false, problem: error.message };
    throw error;
  }

  const report = await fetchReport(config, range);
  cache.set(range, { at: Date.now(), report });
  return { configured: true, report };
}

const eventIs = (value: string) => ({ filter: { fieldName: 'eventName', stringFilter: { matchType: 'EXACT', value } } });
const eventIn = (values: string[]) => ({ filter: { fieldName: 'eventName', inListFilter: { values } } });
const byMetric = (metricName: string) => [{ metric: { metricName }, desc: true }];

/** GA's own placeholder for an event sent without the parameter. */
const NOT_SET = '(not set)';

const LISTING_EVENTS = ['view_property', 'save_property', 'share', 'source_notice_click', 'ask_question'] as const;

async function fetchReport(config: AnalyticsDataConfig, range: AnalyticsRange): Promise<AnalyticsReport> {
  const dateRanges = [{ startDate: `${ANALYTICS_RANGE_DAYS[range] - 1}daysAgo`, endDate: 'today' }];
  const report = (request: ReportRequest) => () => runReport(config, { dateRanges, ...request });
  const counts = (rows: ReportRow[]): CountRow[] =>
    rows.filter((row) => row.dimensions[0] && row.dimensions[0] !== NOT_SET).map((row) => ({ label: row.dimensions[0]!, count: row.metrics[0] ?? 0 }));

  // Each task names the custom dimension it depends on, so a refusal can say what to register.
  const tasks = {
    realtimeUsers: section(() => runRealtimeReport(config, { metrics: [{ name: 'activeUsers' }] }), (rows) => rows[0]?.metrics[0] ?? 0),
    totals: section(
      report({
        metrics: ['activeUsers', 'newUsers', 'sessions', 'screenPageViews', 'userEngagementDuration', 'engagementRate', 'averageSessionDuration'].map(
          (name) => ({ name }),
        ),
      }),
      (rows): Totals => {
        const [activeUsers = 0, newUsers = 0, sessions = 0, pageViews = 0, engagementSeconds = 0, engagementRate = 0, averageSessionSeconds = 0] =
          rows[0]?.metrics ?? [];
        return { activeUsers, newUsers, sessions, pageViews, engagementSeconds, engagementRate, averageSessionSeconds };
      },
    ),
    daily: section(
      report({
        dimensions: [{ name: 'date' }],
        metrics: [{ name: 'activeUsers' }, { name: 'screenPageViews' }],
        orderBys: [{ dimension: { dimensionName: 'date' } }],
        limit: 100,
      }),
      (rows): DailyPoint[] =>
        rows.map(({ dimensions: [date = ''], metrics: [activeUsers = 0, pageViews = 0] }) => ({
          date: `${date.slice(0, 4)}-${date.slice(4, 6)}-${date.slice(6, 8)}`,
          activeUsers,
          pageViews,
        })),
    ),
    visitorTypes: section(
      report({
        dimensions: [{ name: 'customUser:visitor_type' }],
        metrics: [{ name: 'activeUsers' }, { name: 'sessions' }, { name: 'screenPageViews' }, { name: 'userEngagementDuration' }],
      }),
      (rows): VisitorTypeRow[] =>
        rows.map(({ dimensions: [type = ''], metrics: [users = 0, sessions = 0, pageViews = 0, engagementSeconds = 0] }) => ({
          type: type === 'member' || type === 'guest' ? type : 'unknown',
          users,
          sessions,
          pageViews,
          engagementSeconds,
        })),
      { dimension: 'visitor_type', scope: 'user' },
    ),
    pages: section(
      report({
        dimensions: [{ name: 'pagePath' }],
        metrics: [{ name: 'screenPageViews' }, { name: 'activeUsers' }, { name: 'userEngagementDuration' }],
        orderBys: byMetric('screenPageViews'),
        limit: 25,
      }),
      (rows): PageRow[] =>
        rows.map(({ dimensions: [path = ''], metrics: [views = 0, users = 0, engagement = 0] }) => ({
          path,
          views,
          users,
          averageSeconds: users > 0 ? engagement / users : 0,
        })),
    ),
    events: section(
      report({ dimensions: [{ name: 'eventName' }], metrics: [{ name: 'eventCount' }, { name: 'totalUsers' }], orderBys: byMetric('eventCount'), limit: 50 }),
      (rows): EventRow[] => rows.map(({ dimensions: [name = ''], metrics: [count = 0, users = 0] }) => ({ name, count, users })),
    ),
    clicks: section(
      report({
        dimensions: [{ name: 'customEvent:element_label' }],
        metrics: [{ name: 'eventCount' }],
        dimensionFilter: eventIs('ui_click'),
        orderBys: byMetric('eventCount'),
        limit: 30,
      }),
      counts,
      { dimension: 'element_label', scope: 'event' },
    ),
    listings: section(
      report({
        dimensions: [{ name: 'customEvent:listing' }, { name: 'eventName' }],
        metrics: [{ name: 'eventCount' }],
        dimensionFilter: eventIn([...LISTING_EVENTS]),
        orderBys: byMetric('eventCount'),
        limit: 2000,
      }),
      (rows) => listingActivity(rows.map(({ dimensions: [listing = '', event = ''], metrics: [count = 0] }) => ({ listing, event, count }))),
      { dimension: 'listing', scope: 'event' },
    ),
    shareMethods: section(
      report({
        dimensions: [{ name: 'customEvent:method' }],
        metrics: [{ name: 'eventCount' }],
        dimensionFilter: eventIs('share'),
        orderBys: byMetric('eventCount'),
      }),
      counts,
      { dimension: 'method', scope: 'event' },
    ),
    downloads: section(
      report({
        dimensions: [{ name: 'customEvent:file_kind' }],
        metrics: [{ name: 'eventCount' }],
        dimensionFilter: eventIs('file_download'),
        orderBys: byMetric('eventCount'),
      }),
      counts,
      { dimension: 'file_kind', scope: 'event' },
    ),
    channels: section(
      report({ dimensions: [{ name: 'sessionDefaultChannelGroup' }], metrics: [{ name: 'sessions' }], orderBys: byMetric('sessions'), limit: 10 }),
      counts,
    ),
    devices: section(report({ dimensions: [{ name: 'deviceCategory' }], metrics: [{ name: 'activeUsers' }], orderBys: byMetric('activeUsers') }), counts),
    cities: section(
      report({ dimensions: [{ name: 'city' }], metrics: [{ name: 'activeUsers' }], orderBys: byMetric('activeUsers'), limit: 10 }),
      counts,
    ),
  };

  const entries = Object.entries(tasks) as Array<[keyof typeof tasks, () => Promise<Section<unknown>>]>;
  const results = await inBatches(entries.map(([, run]) => run), CONCURRENCY);
  const sections = Object.fromEntries(entries.map(([key], index) => [key, results[index]]));

  return {
    range,
    sample: false,
    generatedAt: new Date().toISOString(),
    ...(sections as Omit<AnalyticsReport, 'range' | 'sample' | 'generatedAt'>),
  };
}

/** One report, turned into a section that records why it failed instead of throwing. */
function section<T>(
  run: () => Promise<ReportRow[]>,
  map: (rows: ReportRow[]) => T,
  custom?: { dimension: string; scope: 'event' | 'user' },
): () => Promise<Section<T>> {
  return async () => {
    try {
      return { state: 'ok', data: map(await run()) };
    } catch (error) {
      if (custom && error instanceof ReportDefinitionError) {
        return { state: 'needs_dimension', dimension: custom.dimension, scope: custom.scope };
      }
      logger.warn('analytics.report_failed', { error, dimension: custom?.dimension });
      return { state: 'unavailable' };
    }
  };
}

async function inBatches<T>(tasks: Array<() => Promise<T>>, size: number): Promise<T[]> {
  const results: T[] = [];
  for (let start = 0; start < tasks.length; start += size) {
    results.push(...(await Promise.all(tasks.slice(start, start + size).map((task) => task()))));
  }
  return results;
}

function listingActivity(rows: Array<{ listing: string; event: string; count: number }>): ListingActivityRow[] {
  const byListing = new Map<string, ListingActivityRow>();
  for (const { listing, event, count } of rows) {
    if (!listing || listing === NOT_SET) continue;
    const row = byListing.get(listing) ?? { listing, views: 0, saves: 0, shares: 0, noticeOpens: 0, questions: 0 };
    if (event === 'view_property') row.views += count;
    else if (event === 'save_property') row.saves += count;
    else if (event === 'share') row.shares += count;
    else if (event === 'source_notice_click') row.noticeOpens += count;
    else if (event === 'ask_question') row.questions += count;
    byListing.set(listing, row);
  }
  return [...byListing.values()].sort((a, b) => b.views - a.views || b.saves - a.saves).slice(0, 25);
}

/**
 * Made-up but plausible figures, so the demo site shows every part of the page. Seeded
 * from the range, so a reload does not reshuffle them. Never used where GA is configured.
 */
async function sampleReport(range: AnalyticsRange): Promise<AnalyticsReport> {
  const days = ANALYTICS_RANGE_DAYS[range];
  let seed = days * 7919;
  const random = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  const between = (low: number, high: number) => Math.round(low + random() * (high - low));
  const ok = <T>(data: T): Section<T> => ({ state: 'ok', data });

  const today = new Date();
  const daily: DailyPoint[] = Array.from({ length: days }, (_, index) => {
    const date = new Date(today.getTime() - (days - 1 - index) * 86_400_000);
    const weekend = date.getUTCDay() === 0 || date.getUTCDay() === 6;
    const activeUsers = between(weekend ? 90 : 140, weekend ? 160 : 260);
    return { date: date.toISOString().slice(0, 10), activeUsers, pageViews: Math.round(activeUsers * (2.6 + random())) };
  });
  const users = daily.reduce((sum, day) => sum + day.activeUsers, 0);
  const views = daily.reduce((sum, day) => sum + day.pageViews, 0);
  const slugs = (await findRecentListings(8).catch(() => [])).map((listing) => listing.slug);

  return {
    range,
    sample: true,
    generatedAt: new Date().toISOString(),
    realtimeUsers: ok(between(3, 18)),
    totals: ok({
      activeUsers: users,
      newUsers: Math.round(users * 0.62),
      sessions: Math.round(users * 1.4),
      pageViews: views,
      engagementSeconds: users * between(70, 110),
      engagementRate: 0.58,
      averageSessionSeconds: 142,
    }),
    daily: ok(daily),
    visitorTypes: ok([
      { type: 'guest', users: Math.round(users * 0.78), sessions: Math.round(users * 0.98), pageViews: Math.round(views * 0.66), engagementSeconds: users * 52 },
      { type: 'member', users: Math.round(users * 0.22), sessions: Math.round(users * 0.42), pageViews: Math.round(views * 0.34), engagementSeconds: users * 41 },
    ]),
    pages: ok(
      ['/', '/explore', ...slugs.slice(0, 5).map((slug) => `/listings/${slug}`), '/sign-up', '/blog', '/pricing'].map((path, index) => {
        const pageViews = Math.round(views / (index + 2.2));
        const pageUsers = Math.round(pageViews / 2.1);
        return { path, views: pageViews, users: pageUsers, averageSeconds: between(25, 160) };
      }),
    ),
    events: ok(
      ['page_view', 'user_engagement', 'ui_click', 'view_property', 'scroll', 'search', 'filter_apply', 'save_property', 'share', 'source_notice_click', 'ask_question', 'login', 'unsave_property', 'file_download', 'register']
        .map((name, index) => ({ name, count: Math.round(views / (index * 0.9 + 1)), users: Math.round(users / (index * 0.6 + 1)) })),
    ),
    clicks: ok(
      ['Search', 'View details', 'Favorite', 'Share', 'Sign in to view', "Read the bank's notice", 'Explore', 'Sign up', 'Share on WhatsApp', 'Account menu'].map(
        (label, index) => ({ label, count: Math.round(views / (index * 1.4 + 3)) }),
      ),
    ),
    listings: ok(
      slugs.map((listing, index) => ({
        listing,
        views: Math.round(views / (index * 2 + 6)),
        saves: between(4, 40),
        shares: between(1, 20),
        noticeOpens: between(2, 30),
        questions: between(0, 12),
      })),
    ),
    shareMethods: ok(['whatsapp', 'copy_link', 'native', 'facebook', 'email', 'x'].map((label, index) => ({ label, count: Math.round(80 / (index + 1)) }))),
    downloads: ok([
      { label: 'job_attachment', count: between(5, 30) },
      { label: 'article_attachment', count: between(3, 20) },
    ]),
    channels: ok(['Organic Search', 'Direct', 'Organic Social', 'Referral', 'Email'].map((label, index) => ({ label, count: Math.round(users / (index + 1.5)) }))),
    devices: ok(['mobile', 'desktop', 'tablet'].map((label, index) => ({ label, count: Math.round(users / (index * 2 + 1.3)) }))),
    cities: ok(['Mumbai', 'Pune', 'Delhi', 'Bengaluru', 'Hyderabad', 'Chennai'].map((label, index) => ({ label, count: Math.round(users / (index + 3)) }))),
  };
}
