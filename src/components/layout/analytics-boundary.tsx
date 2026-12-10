import { clientEnv } from '@/lib/env';
import { getSessionForChrome } from '@/server/auth/current-user';
import { hasPermission } from '@/server/auth/rbac';
import { Analytics } from './analytics';

/**
 * Decides, on the server, who Google Analytics counts: signed-in users and signed-out
 * visitors, never anyone who can open the admin. Shares the root layout's session lookup
 * (`getCurrentSession` is memoised per request), so it costs no extra query.
 */
export async function AnalyticsBoundary() {
  const measurementId = clientEnv.NEXT_PUBLIC_GA_MEASUREMENT_ID;
  if (!measurementId) return null;

  const session = await getSessionForChrome();
  const staff = session ? hasPermission(session.user.role, 'admin:access') : false;
  return <Analytics measurementId={measurementId} visitor={staff ? null : session ? 'member' : 'guest'} />;
}
