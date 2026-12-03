import type { RichNode } from './rich-text';

/** Jobs at the company, and people's applications to them. */
export const EMPLOYMENT_LABEL = { full_time: 'Full time', part_time: 'Part time', contract: 'Contract', internship: 'Internship' } as const;
export const WORKPLACE_LABEL = { onsite: 'At the office', hybrid: 'Hybrid', remote: 'Remote' } as const;

export type EmploymentType = keyof typeof EMPLOYMENT_LABEL;
export type Workplace = keyof typeof WORKPLACE_LABEL;

export const APPLICATION_STATUS_LABEL = {
  received: 'Received',
  reviewing: 'In review',
  shortlisted: 'Shortlisted',
  rejected: 'Not selected',
  hired: 'Hired',
} as const;

export type ApplicationStatus = keyof typeof APPLICATION_STATUS_LABEL;

export interface FileLink {
  id: string;
  name: string;
}

export interface JobCard {
  id: string;
  slug: string;
  title: string;
  summary: string;
  city: string;
  state: string;
  employmentType: EmploymentType;
  workplace: Workplace;
  /** Yearly, in whole rupees. */
  salaryMinInr: number | null;
  salaryMaxInr: number | null;
  publishedAt: string | null;
  /** Applications close at this moment. Null: until filled. */
  closesAt: string | null;
}

export interface JobDetail extends JobCard {
  content: RichNode;
  /** A PDF to download. */
  attachment: FileLink | null;
  seoTitle: string | null;
  seoDescription: string | null;
  isDemo: boolean;
  isOpen: boolean;
}

/** What an applicant sees of their own application. */
export interface MyApplication {
  id: string;
  status: ApplicationStatus;
  appliedAt: string;
  job: { slug: string; title: string; city: string };
}
