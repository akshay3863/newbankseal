import 'server-only';

import { createVerify } from 'node:crypto';
import { z } from 'zod';

/**
 * Amazon SNS messages, which is how SES reports bounces and complaints.
 *
 * Anyone can post to the webhook, so a message counts only if it names our own topic and
 * carries a valid signature. The certificate address comes from the message itself, and is
 * used only when it is Amazon's: otherwise a forger would simply supply their own.
 */
const snsMessageSchema = z.object({
  Type: z.enum(['Notification', 'SubscriptionConfirmation', 'UnsubscribeConfirmation']),
  MessageId: z.string(),
  TopicArn: z.string(),
  Message: z.string(),
  Timestamp: z.string(),
  Subject: z.string().optional(),
  SubscribeURL: z.string().optional(),
  Token: z.string().optional(),
  SignatureVersion: z.enum(['1', '2']),
  Signature: z.string(),
  SigningCertURL: z.string(),
});

export type SnsMessage = z.infer<typeof snsMessageSchema>;

/** Amazon's documented order, by message type. Absent fields are left out. */
const SIGNED_FIELDS = {
  Notification: ['Message', 'MessageId', 'Subject', 'Timestamp', 'TopicArn', 'Type'],
  SubscriptionConfirmation: ['Message', 'MessageId', 'SubscribeURL', 'Timestamp', 'Token', 'TopicArn', 'Type'],
  UnsubscribeConfirmation: ['Message', 'MessageId', 'SubscribeURL', 'Timestamp', 'Token', 'TopicArn', 'Type'],
} as const;

export function isAmazonSnsUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && /^sns\.[a-z0-9-]+\.amazonaws\.com$/.test(url.host);
  } catch {
    return false;
  }
}

const certificates = new Map<string, string>();

async function fetchCertificate(url: string): Promise<string> {
  const known = certificates.get(url);
  if (known) return known;
  const response = await fetch(url, { signal: AbortSignal.timeout(5_000) });
  if (!response.ok) throw new Error(`SNS certificate answered ${response.status}`);
  const pem = await response.text();
  certificates.set(url, pem);
  return pem;
}

/** The message, or null when it isn't from `topicArn`. */
export async function readSnsMessage(rawBody: string, topicArn: string | null): Promise<SnsMessage | null> {
  let json: unknown;
  try {
    json = JSON.parse(rawBody);
  } catch {
    return null;
  }
  const parsed = snsMessageSchema.safeParse(json);
  if (!parsed.success || !topicArn || parsed.data.TopicArn !== topicArn) return null;

  const message = parsed.data;
  if (!isAmazonSnsUrl(message.SigningCertURL) || !new URL(message.SigningCertURL).pathname.endsWith('.pem')) return null;

  const signed = SIGNED_FIELDS[message.Type]
    .flatMap((field) => (message[field] === undefined ? [] : [`${field}\n${message[field]}\n`]))
    .join('');
  const verifier = createVerify(message.SignatureVersion === '1' ? 'RSA-SHA1' : 'RSA-SHA256').update(signed);
  return verifier.verify(await fetchCertificate(message.SigningCertURL), message.Signature, 'base64') ? message : null;
}

const recipients = z.array(z.object({ emailAddress: z.string() }));
const sesEventSchema = z.object({
  bounce: z.object({ bounceType: z.string(), bouncedRecipients: recipients }).optional(),
  complaint: z.object({ complainedRecipients: recipients }).optional(),
});

/** Addresses to stop writing to. A full mailbox or a holiday reply is temporary, and ignored. */
export function readSesEvent(message: string): { bounced: string[]; complained: string[] } {
  const { bounce, complaint } = sesEventSchema.parse(JSON.parse(message));
  return {
    bounced: bounce?.bounceType === 'Permanent' ? bounce.bouncedRecipients.map((recipient) => recipient.emailAddress) : [],
    complained: complaint?.complainedRecipients.map((recipient) => recipient.emailAddress) ?? [],
  };
}
