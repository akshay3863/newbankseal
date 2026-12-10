import 'server-only';

import { after } from 'next/server';
import { logger } from '@/lib/logger';
import { processBroadcasts } from './broadcasts';

/**
 * Starts sending once the response has gone, so the admin is not left waiting on
 * thousands of emails. What one run cannot finish, the daily job or "Continue sending"
 * picks up.
 */
export function sendInBackground(): void {
  after(async () => {
    try {
      logger.info('broadcast.run', { ...(await processBroadcasts()) });
    } catch (error) {
      logger.error('broadcast.run_failed', { reason: error instanceof Error ? error.name : 'Unknown' });
    }
  });
}
