import type { Metadata } from 'next';
import { Breadcrumb } from '@/components/ui/breadcrumb';
import { Container } from '@/components/ui/container';
import { ArticleGrid } from '@/features/home/components/news-rail';
import { getArticles } from '@/server/services/article-service';

export const metadata: Metadata = {
  title: 'News and guides',
  description: 'Guides to buying property and assets at bank auctions in India.',
  alternates: { canonical: '/blog' },
};

export const dynamic = 'force-dynamic';

export default async function BlogPage() {
  const articles = await getArticles('article');
  return (
    <Container className="py-block">
      <Breadcrumb items={[{ label: 'Home', href: '/' }, { label: 'News and guides' }]} />
      <h1 className="my-block font-display text-h3 font-extrabold text-ink-900">News and guides</h1>
      {articles.length === 0 ? <p className="text-sm text-ink-500">Nothing published yet.</p> : <ArticleGrid articles={articles} />}
    </Container>
  );
}
