/**
 * An admin broadcast as its recipients see it: the parts shared by the email, the browser
 * notification and the service worker that shows it (`public/sw.js`).
 */

/** A link under the message. The first is drawn as a button; the rest as plain links. */
export interface BroadcastLink {
  label: string;
  /** Absolute `https://` address, or a path on this site such as `/explore`. */
  url: string;
}

export const MAX_BROADCAST_LINKS = 3;

/**
 * What a push message carries. `public/sw.js` reads exactly these keys, so a change here is
 * a change there. Kept small: push services reject payloads over about 4 KB.
 */
export interface PushPayload {
  title: string;
  body: string;
  /** Small square shown beside the text. Always our own mark. */
  icon: string;
  /** Large picture under the text, where the browser supports one. */
  image?: string;
  /** Opened when the notification is clicked. */
  url: string;
  /** Notifications with the same tag replace each other rather than stacking. */
  tag: string;
}
