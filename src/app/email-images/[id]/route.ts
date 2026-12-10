import { notFound } from '@/lib/errors';
import { contentIdSchema } from '@/lib/validation/content';
import { defineRoute } from '@/server/api/route-handler';
import { openFile } from '@/server/services/file-service';

/**
 * An uploaded picture, for broadcast emails. Webmail shows an email inside its own page, so
 * these may be loaded cross-origin (next.config.ts), unlike `/files/*`. Only public images
 * are served here: a PDF, or anyone's CV, is a 404 whoever asks.
 */
export const GET = defineRoute({ params: contentIdSchema }, async ({ params }) => {
  const file = await openFile(null, params.id);
  if (file.isPrivate || !file.contentType.startsWith('image/')) throw notFound();
  return new Response(new Uint8Array(file.data), {
    headers: {
      'content-type': file.contentType,
      'cache-control': 'public, max-age=31536000, immutable',
      'content-disposition': 'inline',
    },
  });
});

export const dynamic = 'force-dynamic';
