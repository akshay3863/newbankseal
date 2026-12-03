import type { Metadata } from 'next';
import { SectionPage } from '@/components/layout/section-page';
import { ArticleForm } from '@/features/admin/components/content-forms';
import { requirePagePermission } from '@/server/auth/current-user';

export const metadata: Metadata = { title: 'New article' };

export default async function NewArticlePage() {
  await requirePagePermission('content:manage', '/admin/articles/new');
  return (
    <SectionPage title="New article">
      <ArticleForm />
    </SectionPage>
  );
}
