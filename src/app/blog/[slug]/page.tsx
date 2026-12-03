import type { Metadata } from 'next';
import Image from 'next/image';
import { notFound } from 'next/navigation';
import { cache } from 'react';
import { Breadcrumb } from '@/components/ui/breadcrumb';
import { Container } from '@/components/ui/container';
import { DEMO_ARTICLE_PREFIX } from '@/domain/listing';
import { formatDate } from '@/lib/format';
import { breadcrumbList, JsonLd } from '@/lib/seo/structured-data';
import { getArticle } from '@/server/services/article-service';

export const dynamic = 'force-dynamic';

interface Props {
  params: Promise<{ slug: string }>;
}

const load = cache(getArticle);

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const article = await load((await params).slug);
  if (!article) return { title: 'Article not found' };
  const worthIndexing = article.body && !article.body.startsWith(DEMO_ARTICLE_PREFIX);
  return {
    title: article.title,
    description: article.excerpt ?? undefined,
    alternates: { canonical: `/blog/${article.slug}` },
    openGraph: { type: 'article', title: article.title, images: article.coverImageUrl ? [article.coverImageUrl] : undefined },
    ...(worthIndexing ? {} : { robots: { index: false, follow: true } }),
  };
}

export default async function ArticlePage({ params }: Props) {
  const article = await load((await params).slug);
  if (!article) notFound();
  const trail = [{ label: 'Home', href: '/' }, { label: 'News and guides', href: '/blog' }, { label: article.title }];

  return (
    <Container className="py-block">
      <JsonLd data={breadcrumbList(trail, `/blog/${article.slug}`)} />
      <Breadcrumb items={trail} />
      <article className="mx-auto mt-block max-w-2xl">
        <h1 className="font-display text-h2 font-extrabold text-ink-900">{article.title}</h1>
        <p className="mt-3 text-sm text-ink-500">
          {article.publishedAt ? `${formatDate(article.publishedAt)} · ` : ''}
          {article.readMinutes} min read
        </p>
        {article.coverImageUrl ? (
          <div className="relative mt-block aspect-2/1 overflow-hidden rounded-card bg-ink-100">
            <Image src={article.coverImageUrl} alt="" fill priority sizes="(min-width: 768px) 42rem, 100vw" className="object-cover" />
          </div>
        ) : null}
        <div className="mt-block space-y-4 text-body leading-relaxed text-ink-700">
          {(article.body ?? article.excerpt ?? '').split(/\n\s*\n/).map((paragraph, index) => (
            <p key={index}>{paragraph}</p>
          ))}
        </div>
      </article>
    </Container>
  );
}
