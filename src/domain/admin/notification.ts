/** A line of the admin's email log. Never the message itself. */
export interface AdminDelivery {
  id: string;
  email: string;
  /** `auction_reminder`, `saved_search_digest`, `broadcast_email` or `broadcast_push`. */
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
  broadcast_email: 'Broadcast (email)',
  broadcast_push: 'Broadcast (browser)',
};

export type BroadcastKind = 'announcement' | 'service';

export const BROADCAST_KIND: Record<BroadcastKind, { label: string; hint: string }> = {
  announcement: {
    label: 'Announcement',
    hint: 'News or offers. Emailed only to people who turned on “News and offers”, with a link to stop.',
  },
  service: {
    label: 'Service notice',
    hint: 'Something every account holder needs to know: an outage, a change to the terms. Emailed to everyone. Never use it for offers.',
  },
};

/** How many of a broadcast's messages reached each state, for one channel. */
export type BroadcastTotals = Record<DeliveryStatus, number>;

/** A broadcast in the admin's list. The message itself is not repeated here. */
export interface AdminBroadcast {
  id: string;
  kind: BroadcastKind;
  title: string;
  sendEmail: boolean;
  sendPush: boolean;
  status: 'sending' | 'sent';
  createdByName: string | null;
  createdAt: string;
  completedAt: string | null;
  email: BroadcastTotals;
  push: BroadcastTotals;
}

/** Who a broadcast would reach right now. */
export interface BroadcastAudience {
  /** Confirmed addresses that asked for news and offers. */
  announcementEmails: number;
  /** Every confirmed address on an open account. */
  serviceEmails: number;
  /** People with at least one browser that accepts our notifications. */
  pushPeople: number;
}
