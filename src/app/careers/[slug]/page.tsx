import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { cache } from 'react';
import { Breadcrumb } from '@/components/ui/breadcrumb';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Container } from '@/components/ui/container';
import { RichTextView } from '@/components/ui/rich-text-view';
import { APPLICATION_STATUS_LABEL } from '@/domain/job';
import { ApplyForm } from '@/features/careers/apply-form';
import { jobFacts } from '@/features/careers/job-facts';
import { jobPosting } from '@/lib/seo/job-posting';
import { breadcrumbList, JsonLd } from '@/lib/seo/structured-data';
import { getCurrentSession } from '@/server/auth/current-user';
import { getProfile } from '@/server/services/account-security-service';
import { getJob, getMyApplications } from '@/server/services/job-service';

export const dynamic = 'force-dynamic';

interface Props {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ from?: string | string[] }>;
}

const load = cache(getJob);

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const job = await load((await params).slug);
  if (!job) return { title: 'Job not found' };
  const title = job.seoTitle ?? `${job.title}, ${job.city}`;
  const description = job.seoDescription ?? job.summary;
  return {
    title,
    description,
    alternates: { canonical: `/careers/${job.slug}` },
    openGraph: { title, description, url: `/careers/${job.slug}` },
    ...(job.isOpen && !job.isDemo ? {} : { robots: { index: false, follow: true } }),
  };
}

export default async function JobPage({ params, searchParams }: Props) {
  const job = await load((await params).slug);
  if (!job) notFound();
  const path = `/careers/${job.slug}`;
  const trail = [{ label: 'Home', href: '/' }, { label: 'Jobs', href: '/careers' }, { label: job.title }];
  // Opened from the account's application list, the visible trail leads back there.
  // Structured data keeps the public trail: crawlers never see an account page.
  const fromApplications = (await searchParams).from === 'applications';
  const visibleTrail = fromApplications
    ? [{ label: 'Home', href: '/' }, { label: 'Job applications', href: '/account/applications' }, { label: job.title }]
    : trail;
  const session = await getCurrentSession();
  const [profile, applications] = session ? await Promise.all([getProfile(session), getMyApplications(session)]) : [null, []];
  const mine = applications.find((application) => application.job.slug === job.slug);

  return (
    <Container className="py-block">
      <JsonLd data={{ '@graph': [breadcrumbList(trail, path), ...(job.isOpen && !job.isDemo ? [jobPosting(job)] : [])] }} />
      <Breadcrumb items={visibleTrail} />
      <div className="mt-block grid items-start gap-block lg:grid-cols-[minmax(0,1fr)_22rem]">
        <article className="min-w-0">
          <h1 className="font-display text-h2 font-extrabold text-ink-900">{job.title}</h1>
          <p className="mt-3 mb-block text-sm text-ink-500">{jobFacts(job).join(' · ')}</p>
          <RichTextView content={job.content} />
          {job.attachment ? (
            <Button asChild variant="soft" className="mt-block">
              <a href={`/files/${job.attachment.id}`} data-track="file_download" data-track-file-kind="job_attachment">Download {job.attachment.name}</a>
            </Button>
          ) : null}
        </article>
        {/* Sticky beside a long description, so the form stays in reach while the reader
            scrolls — the same offset as the legal pages' contents rail, clearing the
            sticky header. The application form is taller than a laptop screen, so the
            card is capped at the viewport and scrolls inside itself rather than having
            its lower half pinned out of sight. Below `lg` it stacks under the job and
            scrolls with the page. */}
        <Card className="p-card lg:sticky lg:top-[calc(var(--spacing-header)_+_var(--spacing-gap))] lg:max-h-[calc(100dvh_-_var(--spacing-header)_-_2_*_var(--spacing-gap))] lg:overflow-y-auto lg:overscroll-contain">
          {mine ? (
            <>
              <h2 className="text-h5 font-bold text-ink-900">You have applied</h2>
              <p className="mt-2 text-sm text-ink-600">Status: {APPLICATION_STATUS_LABEL[mine.status]}</p>
            </>
          ) : !job.isOpen ? (
            <p className="text-sm text-ink-600">Applications for this job have closed.</p>
          ) : profile ? (
            <ApplyForm slug={job.slug} jobTitle={job.title} profile={profile} />
          ) : (
            <>
              <h2 className="text-h5 font-bold text-ink-900">Apply for this job</h2>
              <p className="mt-2 mb-4 text-sm text-ink-600">Sign in first, so you can follow your application.</p>
              <Button asChild size="lg" className="w-full">
                <Link href={`/sign-in?next=${encodeURIComponent(path)}`}>Sign in to apply</Link>
              </Button>
            </>
          )}
        </Card>
      </div>
    </Container>
  );
}
