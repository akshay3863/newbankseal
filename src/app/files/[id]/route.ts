import { PDF_TYPE } from '@/lib/file-types';
import { contentIdSchema } from '@/lib/validation/content';
import { defineRoute } from '@/server/api/route-handler';
import { openFile } from '@/server/services/file-service';

/**
 * An uploaded image or PDF. Outside `/api` because those answers are never cached, and the
 * images in an article should be. A file never changes: a new upload has a new address.
 */
export const GET = defineRoute({ params: contentIdSchema }, async ({ params, session }) => {
  const file = await openFile(session, params.id);
  return new Response(new Uint8Array(file.data), {
    headers: {
      'content-type': file.contentType,
      'cache-control': file.isPrivate ? 'private, no-store' : 'public, max-age=31536000, immutable',
      // Downloaded, not shown: a PDF opened here would run inside our own site's address.
      'content-disposition':
        file.contentType === PDF_TYPE ? `attachment; filename*=UTF-8''${encodeURIComponent(file.name)}` : 'inline',
    },
  });
});

export const dynamic = 'force-dynamic';
