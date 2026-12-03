/** Where a message from the contact page stands. The database also allows `qualified`, which nothing uses. */
export const MESSAGE_STATUS_LABEL = { new: 'New', contacted: 'Replied', closed: 'Closed' } as const;
export type MessageStatus = keyof typeof MESSAGE_STATUS_LABEL;
