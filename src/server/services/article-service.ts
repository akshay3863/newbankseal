import 'server-only';

import type { Article, ArticleCard, ArticleKind } from '@/domain/listing';
import { findArticle, findPublishedArticles } from '@/server/repositories/content-repository';

/** The blog and the case studies. Written in `/admin/articles`. */
export function getArticles(kind: ArticleKind): Promise<ArticleCard[]> {
  return findPublishedArticles(48, { kind });
}

export function getArticle(kind: ArticleKind, slug: string): Promise<Article | null> {
  return findArticle(kind, slug);
}
