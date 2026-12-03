import { z } from 'zod';
import { MAX_PAGE, MAX_PER_PAGE } from '@/domain/api';

export const adminDeliveryQuerySchema = z.object({
  status: z.enum(['pending', 'sent', 'failed', 'suppressed']).optional(),
  page: z.coerce.number().int().min(1).max(MAX_PAGE).default(1),
  perPage: z.coerce.number().int().min(1).max(MAX_PER_PAGE).default(25),
});

export type AdminDeliveryQuery = z.infer<typeof adminDeliveryQuerySchema>;
