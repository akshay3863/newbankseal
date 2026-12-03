import { EMPLOYMENT_LABEL, WORKPLACE_LABEL, type JobCard } from '@/domain/job';
import { formatDate, formatInr } from '@/lib/format';

/** The short facts shown under a job's title. */
export function jobFacts(job: JobCard): string[] {
  const { salaryMinInr: low, salaryMaxInr: high } = job;
  const pay = low && high ? `${formatInr(low)} to ${formatInr(high)} a year` : low ? `From ${formatInr(low)} a year` : high ? `Up to ${formatInr(high)} a year` : null;
  return [
    `${job.city}, ${job.state}`,
    WORKPLACE_LABEL[job.workplace],
    EMPLOYMENT_LABEL[job.employmentType],
    pay,
    job.closesAt && `Apply by ${formatDate(job.closesAt)}`,
  ].filter((fact): fact is string => Boolean(fact));
}
