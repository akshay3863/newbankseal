/** A line of the admin's email log. Never the message itself. */
export interface AdminDelivery {
  id: string;
  email: string;
  /** `auction_reminder` or `saved_search_digest`. */
  eventType: string;
  status: DeliveryStatus;
  attempts: number;
  lastError: string | null;
  createdAt: string;
}

export type DeliveryStatus = 'pending' | 'sent' | 'failed' | 'suppressed';

export const DELIVERY_STATUS_LABEL: Record<DeliveryStatus, string> = {
  pending: 'Sending',
  sent: 'Sent',
  failed: 'Failed',
  suppressed: 'Not sent: address blocked',
};

export const EVENT_LABEL: Record<string, string> = {
  auction_reminder: 'Auction reminder',
  saved_search_digest: 'New listings',
};
