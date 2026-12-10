/*
 * Bank Seal service worker. It does one thing: show the notifications our server pushes
 * (`src/server/push`), and open their link when clicked. It caches nothing and never
 * intercepts a request, so the site behaves exactly as it does without it.
 *
 * The payload is `PushPayload` in `src/domain/broadcast.ts`. Only our server can send one
 * (it is signed with our VAPID key and encrypted for this browser), but every field is
 * still checked, as anything read from outside should be.
 */

const FALLBACK_TITLE = 'Bank Seal';

const text = (value, max) => (typeof value === 'string' ? value.slice(0, max) : '');

/** Our own pages, or an https address. Never javascript:, data: and the like. */
function safeUrl(value) {
  try {
    const url = new URL(typeof value === 'string' ? value : '/', self.location.origin);
    return url.origin === self.location.origin || url.protocol === 'https:' ? url.href : self.location.origin + '/';
  } catch {
    return self.location.origin + '/';
  }
}

self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = {};
  }

  const options = {
    body: text(data.body, 300),
    icon: safeUrl(data.icon || '/brand/notification-icon.png'),
    badge: safeUrl('/brand/notification-icon.png'),
    tag: text(data.tag, 80) || undefined,
    data: { url: safeUrl(data.url) },
  };
  if (data.image) options.image = safeUrl(data.image);

  event.waitUntil(self.registration.showNotification(text(data.title, 120) || FALLBACK_TITLE, options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = safeUrl(event.notification.data && event.notification.data.url);

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windows) => {
      const open = windows.find((client) => client.url === url && 'focus' in client);
      return open ? open.focus() : self.clients.openWindow(url);
    }),
  );
});
