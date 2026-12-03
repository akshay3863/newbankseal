import { ADMIN, expect, open, signIn, test } from './helpers';

test('a reminder is sent once, shows in the admin log, and can be stopped from its link', async ({ page, browser }) => {
  const run = () =>
    page.request.post('/api/internal/jobs/auction-reminders', {
      headers: { authorization: 'Bearer demo-cron-secret-for-local-use-only' },
    });
  const first = (await (await run()).json()) as { data: { sent: number } };
  const second = (await (await run()).json()) as { data: { sent: number } };
  expect(second.data.sent).toBe(0);
  // Another run of this suite may have sent it already.
  expect(first.data.sent).toBeLessThanOrEqual(1);

  await signIn(page, ADMIN);
  await open(page, '/admin/notifications');
  await expect(page.getByRole('row', { name: /buyer@demo.example Auction reminder Sent/ })).toBeVisible();

  // The template preview carries a working link, for the admin looking at it.
  const preview = await page.getByText(/Stop these emails: http/).first().textContent();
  const link = preview?.match(/Stop these emails: (\S+)/)?.[1] ?? '';

  const visitor = await (await browser.newContext()).newPage();
  await open(visitor, link);
  await visitor.getByRole('button', { name: 'Stop auction reminders' }).click();
  await expect(visitor.getByRole('heading', { name: 'Done' })).toBeVisible();
  await open(visitor, link.slice(0, -3));
  await expect(visitor.getByRole('heading', { name: 'This link is incomplete' })).toBeVisible();
});
