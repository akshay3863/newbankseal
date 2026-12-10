import { z } from 'zod';
import { MAX_PAGE, MAX_PER_PAGE } from '@/domain/api';

/** `/admin/users` table filters (04). Read-only: no schema here changes a user. */
export const adminUserQuerySchema = z.object({
  /** Email or name. */
  q: z.string().trim().max(120).optional(),
  /** Never `admin`: super admins are not listed (`admin-user-repository.ts`). */
  role: z.enum(['buyer', 'seller', 'bank_officer']).optional(),
  status: z.enum(['pending_verification', 'active', 'suspended', 'deactivated']).optional(),
  page: z.coerce.number().int().min(1).max(MAX_PAGE).default(1),
  perPage: z.coerce.number().int().min(1).max(MAX_PER_PAGE).default(25),
  /** The user whose details are open in the popup. */
  view: z.string().uuid().optional(),
});

export type AdminUserQuery = z.infer<typeof adminUserQuerySchema>;
