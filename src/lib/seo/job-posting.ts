import type { EmploymentType, JobDetail } from '@/domain/job';
import { toPlainText } from '@/domain/rich-text';
import { clientEnv } from '@/lib/env';
import { siteConfig } from '@/lib/site-config';

const TYPE: Record<EmploymentType, string> = { full_time: 'FULL_TIME', part_time: 'PART_TIME', contract: 'CONTRACTOR', internship: 'INTERN' };
const escape = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** What Google needs to list a job in its own job search. Only for jobs still open. */
export function jobPosting(job: JobDetail) {
  const origin = clientEnv.NEXT_PUBLIC_APP_URL;
  return {
    '@type': 'JobPosting',
    title: job.title,
    description: toPlainText(job.content).split('\n').map((line) => `<p>${escape(line)}</p>`).join(''),
    datePosted: job.publishedAt,
    ...(job.closesAt ? { validThrough: job.closesAt } : {}),
    employmentType: TYPE[job.employmentType],
    hiringOrganization: { '@type': 'Organization', name: siteConfig.name, sameAs: origin, logo: `${origin}/icon.png` },
    jobLocation: {
      '@type': 'Place',
      address: { '@type': 'PostalAddress', addressLocality: job.city, addressRegion: job.state, addressCountry: 'IN' },
    },
    ...(job.workplace === 'remote'
      ? { jobLocationType: 'TELECOMMUTE', applicantLocationRequirements: { '@type': 'Country', name: 'India' } }
      : {}),
    ...(job.salaryMinInr || job.salaryMaxInr
      ? {
          baseSalary: {
            '@type': 'MonetaryAmount',
            currency: 'INR',
            value: {
              '@type': 'QuantitativeValue',
              unitText: 'YEAR',
              ...(job.salaryMinInr ? { minValue: job.salaryMinInr } : {}),
              ...(job.salaryMaxInr ? { maxValue: job.salaryMaxInr } : {}),
            },
          },
        }
      : {}),
  };
}
