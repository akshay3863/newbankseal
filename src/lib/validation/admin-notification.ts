import { z } from 'zod';
import { MAX_PAGE, MAX_PER_PAGE } from '@/domain/api';
import { MAX_BROADCAST_LINKS } from '@/domain/broadcast';

export const adminDeliveryQuerySchema = z.object({
  status: z.enum(['pending', 'sent', 'failed', 'suppressed']).optional(),
  page: z.coerce.number().int().min(1).max(MAX_PAGE).default(1),
  perPage: z.coerce.number().int().min(1).max(MAX_PER_PAGE).default(25),
});

export type AdminDeliveryQuery = z.infer<typeof adminDeliveryQuerySchema>;

/**
 * A link in a broadcast: an `https://` address, or a path on this site. Nothing else — no
 * `http:`, which a mail client would open unencrypted, and no `javascript:` or `data:`,
 * which have no business in an email. `//host` is refused because browsers read it as
 * another site.
 */
const linkUrl = z
  .string()
  .trim()
  .min(1, 'Add the address')
  .max(500)
  .refine((value) => {
    if (/^\/(?!\/)[^\s\\]*$/.test(value)) return true;
    try {
      const url = new URL(value);
      return url.protocol === 'https:' && !url.username && !url.password;
    } catch {
      return false;
    }
  }, 'Use an address starting with https://, or a page on this site starting with /');

export const broadcastSchema = z
  .object({
    kind: z.enum(['announcement', 'service']),
    title: z.string().trim().min(1, 'Add a title').max(120),
    body: z.string().trim().min(1, 'Add a message').max(1000),
    /** An image uploaded through `/api/admin/files`; null shows only the logo. */
    imageUrl: z
      .string()
      .regex(/^\/files\/[0-9a-f-]{36}$/, 'Upload the image again')
      .nullable(),
    links: z
      .array(z.object({ label: z.string().trim().min(1, 'Add the link text').max(40), url: linkUrl }))
      .max(MAX_BROADCAST_LINKS),
    email: z.boolean(),
    push: z.boolean(),
  })
  .strict()
  .refine((value) => value.email || value.push, { message: 'Choose email, browser notification or both', path: ['email'] });

export type BroadcastInput = z.infer<typeof broadcastSchema>;

export const broadcastIdSchema = z.object({ id: z.string().uuid() });
