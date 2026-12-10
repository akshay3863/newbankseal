import Link from 'next/link';
import type { ReactNode } from 'react';
import { Card } from '@/components/ui/card';
import {
  EVENT_LABEL,
  FILE_KIND_LABEL,
  SHARE_METHOD_LABEL,
  type AnalyticsReport,
  type CountRow,
  type DailyPoint,
  type Section,
} from '@/domain/admin/analytics';
import { DataTable } from '@/features/admin/components/data-table';
import { cn } from '@/lib/cn';
import { formatCompact, formatCount, formatDate, formatDateTime, formatDuration, formatPercent } from '@/lib/format';

/** The body of `/admin/analytics`. Every block renders from its own section, so one GA refusal never blanks the page. */
export function AnalyticsReportView({ report }: { report: AnalyticsReport }) {
  const events = report.events.state === 'ok' ? new Map(report.events.data.map((row) => [row.name, row.count])) : null;
  const eventCount = (name: string) => events?.get(name) ?? 0;

  return (
    <div className="space-y-block">
      {report.sample ? (
        <p role="note" className="rounded-card border border-warning-500/40 bg-warning-soft p-card text-sm text-ink-700">
          <strong className="font-semibold text-ink-900">Sample figures.</strong> This is the demo site, which has no Google Analytics property.
          With <code>GA_PROPERTY_ID</code> and a service account set, this page shows real visitors.
        </p>
      ) : null}

      <Block title="Visitors">
        <Body section={report.totals}>
          {(totals) => (
            <ul className="grid grid-cols-2 gap-gap sm:grid-cols-3 lg:grid-cols-4">
              <Stat
                label="On the site right now"
                value={report.realtimeUsers.state === 'ok' ? formatCount(report.realtimeUsers.data) : '–'}
                hint="Last 30 minutes"
              />
              <Stat label="Visitors" value={formatCount(totals.activeUsers)} hint={`${formatCount(totals.newUsers)} new`} />
              <Stat label="Visits" value={formatCount(totals.sessions)} />
              <Stat label="Page views" value={formatCount(totals.pageViews)} />
              <Stat
                label="Time on site per visitor"
                value={formatDuration(totals.activeUsers > 0 ? totals.engagementSeconds / totals.activeUsers : 0)}
                hint="Time the page was in front of them"
              />
              <Stat label="Average visit" value={formatDuration(totals.averageSessionSeconds)} />
              <Stat label="Engaged visits" value={formatPercent(totals.engagementRate)} hint="Over 10s, 2+ pages or an action" />
              <Stat label="Total time on site" value={formatDuration(totals.engagementSeconds)} />
            </ul>
          )}
        </Body>
      </Block>

      <Block title="Visitors per day">
        <Body section={report.daily}>{(daily) => <DailyChart points={daily} />}</Body>
      </Block>

      <Block title="Signed in and signed out" note="Staff are never counted, signed in or not.">
        <Body section={report.visitorTypes}>
          {(rows) => (
            <DataTable label="Signed-in members and guests" columns={['Visitors', 'People', 'Visits', 'Page views', 'Time per person']} empty="No visits yet.">
              {rows.map((row) => (
                <tr key={row.type}>
                  <td className="font-medium text-ink-900">
                    {row.type === 'member' ? 'Signed-in members' : row.type === 'guest' ? 'Guests (not signed in)' : 'Before tracking began'}
                  </td>
                  <td>{formatCount(row.users)}</td>
                  <td>{formatCount(row.sessions)}</td>
                  <td>{formatCount(row.pageViews)}</td>
                  <td>{formatDuration(row.users > 0 ? row.engagementSeconds / row.users : 0)}</td>
                </tr>
              ))}
            </DataTable>
          )}
        </Body>
      </Block>

      {events ? (
        <Block title="What visitors did">
          <ul className="grid grid-cols-2 gap-gap sm:grid-cols-3 lg:grid-cols-4">
            <Stat label="Listings viewed" value={formatCount(eventCount('view_property'))} />
            <Stat label="Listings saved" value={formatCount(eventCount('save_property'))} hint={`${formatCount(eventCount('unsave_property'))} removed`} />
            <Stat label="Listings shared" value={formatCount(eventCount('share'))} />
            <Stat label="Bank notices opened" value={formatCount(eventCount('source_notice_click'))} />
            <Stat label="Files downloaded" value={formatCount(eventCount('file_download'))} />
            <Stat label="Questions asked" value={formatCount(eventCount('ask_question'))} />
            <Stat label="Searches and filters" value={formatCount(eventCount('search') + eventCount('filter_apply'))} />
            <Stat label="Sign-ups" value={formatCount(eventCount('register'))} hint={`${formatCount(eventCount('login'))} sign-ins`} />
          </ul>
        </Block>
      ) : null}

      <Block title="Listings" note="By views. Save, share and notice counts are for the same period.">
        <Body section={report.listings}>
          {(rows) => (
            <DataTable label="Activity by listing" columns={['Listing', 'Views', 'Saves', 'Shares', 'Notice opened', 'Questions']} empty="No listing has been viewed yet.">
              {rows.map((row) => (
                <tr key={row.listing}>
                  <td className="max-w-80 break-words">
                    <Link href={`/listings/${row.listing}`} className="text-brand-600 hover:underline">
                      {row.listing}
                    </Link>
                  </td>
                  <td>{formatCount(row.views)}</td>
                  <td>{formatCount(row.saves)}</td>
                  <td>{formatCount(row.shares)}</td>
                  <td>{formatCount(row.noticeOpens)}</td>
                  <td>{formatCount(row.questions)}</td>
                </tr>
              ))}
            </DataTable>
          )}
        </Body>
      </Block>

      <Block title="Pages" note="Time is the average a visitor spent on the page with it in front of them.">
        <Body section={report.pages}>
          {(rows) => (
            <DataTable label="Most viewed pages" columns={['Page', 'Views', 'Visitors', 'Time per visitor']} empty="No page views yet.">
              {rows.map((row) => (
                <tr key={row.path}>
                  <td className="max-w-96 break-words font-medium text-ink-900">{row.path}</td>
                  <td>{formatCount(row.views)}</td>
                  <td>{formatCount(row.users)}</td>
                  <td>{formatDuration(row.averageSeconds)}</td>
                </tr>
              ))}
            </DataTable>
          )}
        </Body>
      </Block>

      <div className="grid gap-block lg:grid-cols-2">
        <Block title="Buttons and links clicked">
          <Body section={report.clicks}>{(rows) => <CountList label="Clicks by button or link" rows={rows} empty="No clicks recorded yet." />}</Body>
        </Block>
        <div className="space-y-block">
          <Block title="How listings were shared">
            <Body section={report.shareMethods}>
              {(rows) => <CountList label="Shares by method" rows={relabel(rows, SHARE_METHOD_LABEL)} empty="Nothing shared yet." />}
            </Body>
          </Block>
          <Block title="Downloads">
            <Body section={report.downloads}>
              {(rows) => (
                <CountList
                  label="Downloads by kind"
                  rows={[...relabel(rows, FILE_KIND_LABEL), ...(events ? [{ label: "Bank's auction notice", count: eventCount('source_notice_click') }] : [])].filter(
                    (row) => row.count > 0,
                  )}
                  empty="Nothing downloaded yet."
                />
              )}
            </Body>
          </Block>
        </div>
      </div>

      <div className="grid gap-block lg:grid-cols-3">
        <Block title="Where visits came from">
          <Body section={report.channels}>{(rows) => <CountList label="Visits by source" rows={rows} empty="No visits yet." />}</Body>
        </Block>
        <Block title="Devices">
          <Body section={report.devices}>
            {(rows) => <CountList label="Visitors by device" rows={rows.map((row) => ({ ...row, label: capitalise(row.label) }))} empty="No visitors yet." />}
          </Body>
        </Block>
        <Block title="Cities">
          <Body section={report.cities}>{(rows) => <CountList label="Visitors by city" rows={rows} empty="No visitors yet." />}</Body>
        </Block>
      </div>

      <Block title="Every event" note="Everything the site reported, including what Google Analytics records by itself.">
        <Body section={report.events}>
          {(rows) => (
            <DataTable label="All events" columns={['Event', 'Name in GA', 'Times', 'Visitors']} empty="No events yet.">
              {rows.map((row) => (
                <tr key={row.name}>
                  <td className="font-medium text-ink-900">{EVENT_LABEL[row.name] ?? row.name}</td>
                  <td>
                    <code className="text-xs text-ink-500">{row.name}</code>
                  </td>
                  <td>{formatCount(row.count)}</td>
                  <td>{formatCount(row.users)}</td>
                </tr>
              ))}
            </DataTable>
          )}
        </Body>
      </Block>

      <p className="text-xs text-ink-500">
        {report.sample ? 'Generated' : 'Read from Google Analytics'} {formatDateTime(report.generatedAt)}. Figures are refreshed every five minutes, and
        Google Analytics itself can take a day to settle.
      </p>
    </div>
  );
}

function Block({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return (
    <section>
      <h2 className="text-h5 font-bold text-ink-900">{title}</h2>
      {note ? <p className="mt-1 text-sm text-ink-500">{note}</p> : null}
      <div className="mt-3">{children}</div>
    </section>
  );
}

/** A section's content, or why it has none. */
function Body<T>({ section, children }: { section: Section<T>; children: (data: T) => ReactNode }) {
  if (section.state === 'ok') return <>{children(section.data)}</>;
  if (section.state === 'needs_dimension') {
    return (
      <Card className="p-card text-sm text-ink-600">
        Register <code className="font-semibold text-ink-900">{section.dimension}</code> as a{' '}
        {section.scope === 'user' ? 'user-scoped' : 'event-scoped'} custom dimension in Google Analytics (Admin → Custom definitions), with the
        same name as its parameter. Figures start from the day it is registered.
      </Card>
    );
  }
  return <Card className="p-card text-sm text-ink-500">Google Analytics did not answer for this part. Try again in a few minutes.</Card>;
}

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <li>
      <Card className="h-full p-card">
        <p className="font-display text-h4 font-extrabold text-ink-900">{value}</p>
        <p className="mt-1 text-sm text-ink-600">{label}</p>
        {hint ? <p className="mt-0.5 text-xs text-ink-500">{hint}</p> : null}
      </Card>
    </li>
  );
}

/** Ranked counts with a bar for scale. The number is always printed: the bar only helps the eye. */
function CountList({ label, rows, empty }: { label: string; rows: CountRow[]; empty: string }) {
  if (rows.length === 0) return <Card className="p-card text-center text-sm text-ink-500">{empty}</Card>;
  const max = Math.max(...rows.map((row) => row.count), 1);
  return (
    <Card className="p-card">
      <ul aria-label={label} className="space-y-3">
        {rows.map((row) => (
          <li key={row.label}>
            <div className="flex items-baseline justify-between gap-3 text-sm">
              <span className="min-w-0 truncate text-ink-700" title={row.label}>
                {row.label}
              </span>
              <span className="shrink-0 font-semibold text-ink-900 tabular-nums">{formatCount(row.count)}</span>
            </div>
            <div className="mt-1 h-1.5 rounded-full bg-ink-100" aria-hidden="true">
              <div className="h-full rounded-full bg-brand-600" style={{ width: `${Math.max((row.count / max) * 100, 2)}%` }} />
            </div>
          </li>
        ))}
      </ul>
    </Card>
  );
}

/**
 * Daily visitors as thin bars, one series, so no legend. Hovering a bar shows its day; the
 * table underneath holds every value for keyboard and screen-reader users.
 */
function DailyChart({ points }: { points: DailyPoint[] }) {
  if (points.length === 0) return <Card className="p-card text-center text-sm text-ink-500">No visits yet.</Card>;
  const max = Math.max(...points.map((point) => point.activeUsers), 1);
  const first = points[0]!;
  const last = points[points.length - 1]!;
  const label = (date: string) => formatDate(`${date}T00:00:00+05:30`);

  return (
    <Card className="p-card">
      <div className="flex items-baseline justify-between text-xs text-ink-500">
        <span>Visitors</span>
        <span className="tabular-nums">Peak {formatCount(max)}</span>
      </div>
      <ol
        aria-label={`Visitors per day, ${label(first.date)} to ${label(last.date)}. Values are in the table below.`}
        className="mt-2 flex h-48 items-end gap-0.5 border-b border-border-strong"
      >
        {points.map((point) => (
          <li key={point.date} className="group relative flex h-full flex-1 items-end">
            <div
              className="w-full rounded-t-sm bg-brand-600 transition-colors group-hover:bg-brand-800"
              style={{ height: `${Math.max((point.activeUsers / max) * 100, 1)}%` }}
            />
            <span
              role="tooltip"
              className={cn(
                'pointer-events-none absolute bottom-full left-1/2 z-10 mb-1 hidden -translate-x-1/2 rounded-md bg-ink-900 px-2 py-1 text-2xs whitespace-nowrap text-white group-hover:block',
              )}
            >
              <strong className="font-semibold">{formatCount(point.activeUsers)}</strong> visitors · {formatCompact(point.pageViews)} views ·{' '}
              {label(point.date)}
            </span>
          </li>
        ))}
      </ol>
      <div className="mt-1.5 flex justify-between text-xs text-ink-500">
        <span>{label(first.date)}</span>
        <span>{label(last.date)}</span>
      </div>

      <details className="mt-3 text-sm">
        <summary className="cursor-pointer text-brand-600">Show as a table</summary>
        <div className="mt-3 max-h-80 overflow-y-auto" role="region" aria-label="Visitors per day, as a table" tabIndex={0}>
          <table className="w-full text-left">
            <thead className="text-xs text-ink-500">
              <tr>
                <th scope="col" className="py-1.5 font-medium">Day</th>
                <th scope="col" className="py-1.5 font-medium">Visitors</th>
                <th scope="col" className="py-1.5 font-medium">Page views</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border-subtle">
              {points.map((point) => (
                <tr key={point.date}>
                  <td className="py-1.5">{label(point.date)}</td>
                  <td className="py-1.5 tabular-nums">{formatCount(point.activeUsers)}</td>
                  <td className="py-1.5 tabular-nums">{formatCount(point.pageViews)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </Card>
  );
}

function relabel(rows: CountRow[], labels: Record<string, string>): CountRow[] {
  return rows.map((row) => ({ ...row, label: labels[row.label] ?? row.label }));
}

function capitalise(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1);
}
