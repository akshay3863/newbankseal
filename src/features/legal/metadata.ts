import type { Metadata } from 'next';
import type { LegalDocument } from './types';

/**
 * Page metadata for a legal document. While the copy is placeholder text the page is
 * kept out of search results: sample wording indexed as a company's privacy policy
 * would outlive its replacement in search caches.
 */
export function legalMetadata(doc: LegalDocument): Metadata {
  return {
    title: doc.title,
    description: doc.summary,
    alternates: { canonical: `/${doc.slug}` },
    ...(doc.draft ? { robots: { index: false, follow: true } } : {}),
  };
}
