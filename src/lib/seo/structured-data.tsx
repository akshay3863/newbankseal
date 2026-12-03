import { clientEnv } from '@/lib/env';
import { serializeJsonLd } from './json-ld';

/** Structured data for search engines. `serializeJsonLd` keeps it from closing the element. */
export function JsonLd({ data }: { data: Record<string, unknown> }) {
  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: serializeJsonLd({ '@context': 'https://schema.org', ...data }) }}
    />
  );
}

/** The same trail the visitor sees. The last item is the current page, which has no link. */
export function breadcrumbList(items: ReadonlyArray<{ label: string; href?: string }>, currentPath: string) {
  return {
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: item.label,
      item: `${clientEnv.NEXT_PUBLIC_APP_URL}${item.href ?? currentPath}`,
    })),
  };
}
