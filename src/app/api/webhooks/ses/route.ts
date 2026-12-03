import { getEmailConfig } from '@/lib/env';
import { AppError } from '@/lib/errors';
import { logger } from '@/lib/logger';
import { defineRoute } from '@/server/api/route-handler';
import { isAmazonSnsUrl, readSesEvent, readSnsMessage } from '@/server/email/sns';
import { suppress } from '@/server/repositories/notification-repository';
import { RATE_LIMITS } from '@/server/security/rate-limit';

const read = (rawBody: string) => readSnsMessage(rawBody, getEmailConfig().snsTopicArn);

/** Bounces and complaints from SES, by way of its SNS topic. */
export const POST = defineRoute(
  {
    access: { kind: 'webhook', verify: async ({ rawBody }) => (await read(rawBody)) !== null },
    rateLimit: RATE_LIMITS.webhook,
  },
  async ({ rawBody, respond }) => {
    const message = await read(rawBody ?? '');
    if (!message) throw new AppError('BAD_REQUEST');

    if (message.Type === 'SubscriptionConfirmation' && message.SubscribeURL && isAmazonSnsUrl(message.SubscribeURL)) {
      // Sent once, when the topic is connected. Opening the link is how we accept.
      await fetch(message.SubscribeURL, { signal: AbortSignal.timeout(5_000) });
      logger.info('email.sns_subscribed');
    } else if (message.Type === 'Notification') {
      const { bounced, complained } = readSesEvent(message.Message);
      await suppress(bounced, 'bounce');
      await suppress(complained, 'complaint');
    }
    return respond.noContent();
  },
);

export const dynamic = 'force-dynamic';
