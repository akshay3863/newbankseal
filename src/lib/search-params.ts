import type { z } from 'zod';

export type SearchParams = Record<string, string | string[] | undefined>;

/**
 * A page's query string, read through a schema. Blank fields are dropped first — a GET form
 * submits every one of them — as is `none`, a select's "no choice" (`form-select.tsx`).
 *
 * An invalid query shows the unfiltered page rather than an error: it is usually an old or
 * hand-edited link.
 */
export function readSearchParams<T extends z.ZodTypeAny>(schema: T, params: SearchParams): z.infer<T> {
  const values = Object.entries(params)
    .map(([key, value]) => [key, Array.isArray(value) ? value[0] : value] as const)
    .filter(([, value]) => value && value !== 'none');
  const parsed = schema.safeParse(Object.fromEntries(values));
  return parsed.success ? parsed.data : schema.parse({});
}

/** The same page with some of its filters changed. Page 1 and blanks stay out of the URL. */
export function withParams(path: string, params: SearchParams, changes: Record<string, string | number>): string {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries({ ...params, ...changes })) {
    const first = Array.isArray(value) ? value[0] : value;
    if (first && first !== 'none' && !(key === 'page' && Number(first) === 1)) query.set(key, String(first));
  }
  const search = query.toString();
  return search ? `${path}?${search}` : path;
}
