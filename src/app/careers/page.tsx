import type { Metadata } from 'next';
import Link from 'next/link';
import { Breadcrumb } from '@/components/ui/breadcrumb';
import { Card } from '@/components/ui/card';
import { Container } from '@/components/ui/container';
import { jobFacts } from '@/features/careers/job-facts';
import { siteConfig } from '@/lib/site-config';
import { getOpenJobs } from '@/server/services/job-service';

export const metadata: Metadata = {
  title: 'Jobs',
  description: `Open jobs at ${siteConfig.name}. See the roles and apply online.`,
  alternates: { canonical: '/careers' },
};

export const dynamic = 'force-dynamic';

export default async function CareersPage() {
  const jobs = await getOpenJobs();
  return (
    <Container className="py-block">
      <Breadcrumb items={[{ label: 'Home', href: '/' }, { label: 'Jobs' }]} />
      <h1 className="my-block font-display text-h3 font-extrabold text-ink-900">Jobs at {siteConfig.name}</h1>
      <ul className="space-y-gap">
        {jobs.map((job) => (
          <li key={job.id}>
            <Card className="relative p-card transition-shadow hover:shadow-lift">
              <h2 className="text-h5 font-bold text-brand-600">
                <Link href={`/careers/${job.slug}`} className="after:absolute after:inset-0 after:content-['']">
                  {job.title}
                </Link>
              </h2>
              <p className="mt-2 text-sm text-ink-700">{job.summary}</p>
              <p className="mt-3 text-xs text-ink-500">{jobFacts(job).join(' · ')}</p>
            </Card>
          </li>
        ))}
      </ul>
      {jobs.length === 0 ? <p className="text-sm text-ink-500">There are no open jobs at the moment.</p> : null}
    </Container>
  );
}
