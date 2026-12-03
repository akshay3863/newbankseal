import type { ApplicationStatus, EmploymentType, FileLink, Workplace } from '@/domain/job';
import type { ArticleKind } from '@/domain/listing';
import type { RichNode } from '@/domain/rich-text';

interface EditableContent {
  id: string;
  slug: string;
  title: string;
  content: RichNode | null;
  attachment: FileLink | null;
  seoTitle: string | null;
  seoDescription: string | null;
  publishedAt: string | null;
  updatedAt: string;
}

export interface AdminArticle extends EditableContent {
  kind: ArticleKind;
  excerpt: string | null;
  coverImageUrl: string | null;
}

export interface AdminJob extends EditableContent {
  summary: string;
  city: string;
  state: string;
  employmentType: EmploymentType;
  workplace: Workplace;
  salaryMinInr: number | null;
  salaryMaxInr: number | null;
  closesAt: string | null;
}

export interface AdminContentRow {
  id: string;
  title: string;
  slug: string;
  publishedAt: string | null;
  updatedAt: string;
}

export interface AdminArticleRow extends AdminContentRow {
  kind: ArticleKind;
}

export interface AdminJobRow extends AdminContentRow {
  closesAt: string | null;
  applicationCount: number;
}

export interface AdminApplication {
  id: string;
  fullName: string;
  email: string;
  phone: string;
  message: string | null;
  resume: FileLink | null;
  status: ApplicationStatus;
  note: string | null;
  appliedAt: string;
  job: { id: string; title: string };
}
