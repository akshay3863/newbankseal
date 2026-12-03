import { adminDeliveryQuerySchema } from '@/lib/validation/admin-notification';
import { defineRoute } from '@/server/api/route-handler';
import { listDeliveries } from '@/server/services/admin/notification-admin-service';

export const GET = defineRoute(
  { permission: 'notification:read_any', query: adminDeliveryQuerySchema },
  async ({ query, session, respond }) => respond.paginated(await listDeliveries(session, query)),
);

export const dynamic = 'force-dynamic';
