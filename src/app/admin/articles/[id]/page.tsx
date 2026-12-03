import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { SectionPage } from '@/components/layout/section-page';
import { ArticleForm } from '@/features/admin/components/content-forms';
import { AppError } from '@/lib/errors';
import { contentIdSchema } from '@/lib/validation/content';
import { requirePagePermission } from '@/server/auth/current-user';
import { getAdminArticle } from '@/server/services/admin/content-admin-service';

export const metadata: Metadata = { title: 'Edit article' };

export default async function EditArticlePage({ params }: { params: Promise<{ id: string }> }) {
  const parsed = contentIdSchema.safeParse(await params);
  if (!parsed.success) notFound();
  const session = await requirePagePermission('content:manage', `/admin/articles/${parsed.data.id}`);
  const article = await getAdminArticle(session, parsed.data.id).catch((error: unknown) => {
    if (error instanceof AppError && error.code === 'NOT_FOUND') notFound();
    throw error;
  });

  return (
    <SectionPage title={article.title}>
      <ArticleForm article={article} />
    </SectionPage>
  );
}
