import 'server-only';

import type { SESv2Client } from '@aws-sdk/client-sesv2';
import type { EmailConfig } from '@/lib/env';
import type { EmailProvider } from './types';

let client: SESv2Client | null = null;

/**
 * Amazon SES. The SDK finds its own credentials, so no key passes through our code, and it
 * is loaded on first use because most requests never send mail.
 *
 * Opt-in mail carries the one-click headers mail providers require of bulk senders
 * (RFC 8058): their own "Unsubscribe" button then works without opening the message.
 */
export function createSesEmailProvider({ from, region, configurationSet }: EmailConfig): EmailProvider {
  return {
    name: 'ses',
    async send(message) {
      const { SendEmailCommand, SESv2Client } = await import('@aws-sdk/client-sesv2');
      client ??= new SESv2Client({ region: region ?? undefined, maxAttempts: 2 });

      const utf8 = (Data: string) => ({ Data, Charset: 'UTF-8' });
      const result = await client.send(
        new SendEmailCommand({
          FromEmailAddress: from ?? undefined,
          Destination: { ToAddresses: [message.to] },
          ConfigurationSetName: configurationSet ?? undefined,
          Content: {
            Simple: {
              Subject: utf8(message.subject),
              Body: { Text: utf8(message.text), Html: utf8(message.html) },
              Headers: message.unsubscribeUrl
                ? [
                    { Name: 'List-Unsubscribe', Value: `<${message.unsubscribeUrl}>` },
                    { Name: 'List-Unsubscribe-Post', Value: 'List-Unsubscribe=One-Click' },
                  ]
                : undefined,
            },
          },
        }),
      );
      return { provider: 'ses', messageId: result.MessageId ?? '' };
    },
  };
}
