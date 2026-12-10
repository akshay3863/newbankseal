import 'server-only';

import { notFound } from 'next/navigation';
import { AppError } from '@/lib/errors';

/** A missing bank or branch is the page's 404, not an error page. */
export function orNotFound<T>(work: Promise<T>): Promise<T> {
  return work.catch((error: unknown) => {
    if (error instanceof AppError && error.code === 'NOT_FOUND') notFound();
    throw error;
  });
}
