import { adminUserQuerySchema } from '@/lib/validation/admin-user';
import { defineRoute } from '@/server/api/route-handler';
import { listAdminUsers } from '@/server/services/admin/user-admin-service';

export const GET = defineRoute(
  { permission: 'user:read_any', query: adminUserQuerySchema },
  async ({ query, session, respond }) => respond.paginated(await listAdminUsers(session, query)),
);

export const dynamic = 'force-dynamic';
