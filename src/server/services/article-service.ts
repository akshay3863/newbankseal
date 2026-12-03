import 'server-only';

import type { Article, ArticleCard } from '@/domain/listing';
import { findArticle, findPublishedArticles } from '@/server/repositories/listing-repository';

/** The news section. Articles are written in the database; there is no editor yet. */
export function getArticles(): Promise<ArticleCard[]> {
  return findPublishedArticles(48);
}

export function getArticle(slug: string): Promise<Article | null> {
  return findArticle(slug);
}
