import 'server-only';

import type { Article, ArticleCard } from '@/domain/listing';
import { findArticle, findPublishedArticles } from '@/server/repositories/content-repository';

/** The public news section. Written in `/admin/articles`. */
export function getArticles(): Promise<ArticleCard[]> {
  return findPublishedArticles(48);
}

export function getArticle(slug: string): Promise<Article | null> {
  return findArticle(slug);
}
