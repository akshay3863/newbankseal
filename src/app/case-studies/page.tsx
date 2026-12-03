import type { Metadata } from 'next';
import { Breadcrumb } from '@/components/ui/breadcrumb';
import { Container } from '@/components/ui/container';
import { ArticleGrid } from '@/features/home/components/news-rail';
import { getArticles } from '@/server/services/article-service';

export const metadata: Metadata = {
  title: 'Case studies',
  description: 'How people have bought property and other assets at bank auctions in India, step by step.',
  alternates: { canonical: '/case-studies' },
};

export const dynamic = 'force-dynamic';

export default async function CaseStudiesPage() {
  const articles = await getArticles('case_study');
  return (
    <Container className="py-block">
      <Breadcrumb items={[{ label: 'Home', href: '/' }, { label: 'Case studies' }]} />
      <h1 className="my-block font-display text-h3 font-extrabold text-ink-900">Case studies</h1>
      {articles.length === 0 ? <p className="text-sm text-ink-500">Nothing published yet.</p> : <ArticleGrid articles={articles} />}
    </Container>
  );
}
