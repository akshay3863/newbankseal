import type { Metadata } from 'next';
import { SectionPage } from '@/components/layout/section-page';
import { Card } from '@/components/ui/card';
import { Chip } from '@/components/ui/chip';
import { ANALYTICS_RANGE_LABEL, ANALYTICS_RANGES } from '@/domain/admin/analytics';
import { AnalyticsReportView } from '@/features/admin/components/analytics-report';
import { readSearchParams, type SearchParams } from '@/lib/search-params';
import { adminAnalyticsQuerySchema } from '@/lib/validation/admin-analytics';
import { requirePagePermission } from '@/server/auth/current-user';
import { getAnalyticsOverview } from '@/server/services/admin/analytics-admin-service';

export const metadata: Metadata = { title: 'Analytics' };

export default async function AdminAnalyticsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const session = await requirePagePermission('analytics:read', '/admin/analytics');
  const { range } = readSearchParams(adminAnalyticsQuerySchema, await searchParams);
  const overview = await getAnalyticsOverview(session, range);

  return (
    <SectionPage
      title="Analytics"
      description="Signed-in users and signed-out visitors, from Google Analytics. Staff are never counted."
      action={
        <nav aria-label="Period" className="flex flex-wrap gap-2">
          {ANALYTICS_RANGES.map((value) => (
            <Chip key={value} href={`/admin/analytics?range=${value}`} active={value === range}>
              {ANALYTICS_RANGE_LABEL[value]}
            </Chip>
          ))}
        </nav>
      }
    >
      {overview.configured ? <AnalyticsReportView report={overview.report} /> : <SetUp problem={overview.problem} />}
    </SectionPage>
  );
}

function SetUp({ problem }: { problem?: string }) {
  return (
    <Card className="p-card text-sm text-ink-700">
      <h2 className="text-h5 font-bold text-ink-900">Connect Google Analytics</h2>
      {problem ? (
        <p role="alert" className="mt-3 rounded-lg bg-warning-soft p-3 text-ink-800">
          {problem}
        </p>
      ) : null}
      <p className="mt-2">Visits are measured once the site has a measurement id. This page reads them back through a service account.</p>
      <ol className="mt-4 list-decimal space-y-2 pl-5">
        <li>
          Set <code>NEXT_PUBLIC_GA_MEASUREMENT_ID</code> to the GA4 web stream&apos;s <code>G-…</code> id and redeploy.
        </li>
        <li>
          In Google Cloud, enable the Google Analytics Data API and the Google Analytics Admin API, and create a service
          account with a JSON key.
        </li>
        <li>In Google Analytics, Admin → Property access management, add the service account&apos;s email as a Viewer.</li>
        <li>
          Set <code>GA_SERVICE_ACCOUNT_EMAIL</code> and <code>GA_SERVICE_ACCOUNT_PRIVATE_KEY</code> from the key file. The
          property is found from the measurement id; set <code>GA_PROPERTY_ID</code> only to read a different one.
        </li>
        <li>
          Register the custom dimensions <code>listing</code>, <code>method</code>, <code>file_kind</code> and <code>element_label</code>{' '}
          (event-scoped) and <code>visitor_type</code> (user-scoped).
        </li>
      </ol>
      <p className="mt-4 text-ink-500">The full steps are in docs/deployment/README.md.</p>
    </Card>
  );
}
