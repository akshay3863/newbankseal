import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { cache } from 'react';
import { articleMetadata, ArticleView } from '@/features/articles/article-view';
import { getArticle } from '@/server/services/article-service';

export const dynamic = 'force-dynamic';

interface Props {
  params: Promise<{ slug: string }>;
}

const load = cache((slug: string) => getArticle('case_study', slug));

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return articleMetadata(await load((await params).slug));
}

export default async function CaseStudyPage({ params }: Props) {
  const article = await load((await params).slug);
  if (!article) notFound();
  return <ArticleView article={article} />;
}
