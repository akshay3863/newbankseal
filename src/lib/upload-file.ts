'use client';

import type { FileLink } from '@/domain/job';
import { requestApi } from '@/lib/csrf-client';
import { MAX_FILE_BYTES } from '@/lib/file-types';

/** Sends one file as the request body. The server checks what it really is. */
export async function uploadFile(path: string, file: File): Promise<{ file: FileLink } | { error: string }> {
  if (file.size > MAX_FILE_BYTES) return { error: 'Use a file of up to 4 MB.' };
  try {
    const result = await requestApi<FileLink>(path, {
      method: 'POST',
      body: file,
      headers: { 'content-type': file.type || 'application/octet-stream', 'x-file-name': encodeURIComponent(file.name) },
    });
    return result.error ? { error: result.error.message } : { file: result.data };
  } catch {
    return { error: 'The upload did not finish. Check your connection and try again.' };
  }
}
