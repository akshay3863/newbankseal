import type { Metadata } from 'next';
import Image from 'next/image';
import { notFound } from 'next/navigation';
import { cache } from 'react';
import { Breadcrumb } from '@/components/ui/breadcrumb';
import { Button } from '@/components/ui/button';
import { Container } from '@/components/ui/container';
import { RichTextView } from '@/components/ui/rich-text-view';
import { clientEnv } from '@/lib/env';
import { formatDate } from '@/lib/format';
import { breadcrumbList, JsonLd } from '@/lib/seo/structured-data';
import { siteConfig } from '@/lib/site-config';
import { getArticle } from '@/server/services/article-service';

export const dynamic = 'force-dynamic';

interface Props {
  params: Promise<{ slug: string }>;
}

const load = cache(getArticle);

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const article = await load((await params).slug);
  if (!article) return { title: 'Article not found' };
  const title = article.seoTitle ?? article.title;
  const description = article.seoDescription ?? article.excerpt ?? undefined;
  return {
    title,
    description,
    alternates: { canonical: `/blog/${article.slug}` },
    openGraph: { type: 'article', title, description, url: `/blog/${article.slug}`, images: article.coverImageUrl ? [article.coverImageUrl] : undefined },
    ...(article.content && !article.isDemo ? {} : { robots: { index: false, follow: true } }),
  };
}

export default async function ArticlePage({ params }: Props) {
  const article = await load((await params).slug);
  if (!article) notFound();
  const path = `/blog/${article.slug}`;
  const absolute = (value: string) => new URL(value, clientEnv.NEXT_PUBLIC_APP_URL).toString();
  const trail = [{ label: 'Home', href: '/' }, { label: 'News and guides', href: '/blog' }, { label: article.title }];

  return (
    <Container className="py-block">
      <JsonLd
        data={{
          '@graph': [
            breadcrumbList(trail, path),
            {
              '@type': 'BlogPosting',
              headline: article.title,
              description: article.excerpt,
              datePublished: article.publishedAt,
              dateModified: article.updatedAt,
              mainEntityOfPage: absolute(path),
              ...(article.coverImageUrl ? { image: [absolute(article.coverImageUrl)] } : {}),
              author: { '@type': 'Organization', name: siteConfig.name, url: clientEnv.NEXT_PUBLIC_APP_URL },
              publisher: { '@type': 'Organization', name: siteConfig.name, logo: absolute('/icon.png') },
            },
          ],
        }}
      />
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
        <div className="mt-block">
          {article.content ? <RichTextView content={article.content} /> : <p className="text-body text-ink-700">{article.excerpt}</p>}
        </div>
        {article.attachment ? (
          <Button asChild variant="soft" className="mt-block">
            <a href={`/files/${article.attachment.id}`}>Download {article.attachment.name}</a>
          </Button>
        ) : null}
      </article>
    </Container>
  );
}
