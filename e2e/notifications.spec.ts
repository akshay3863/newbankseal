import { ADMIN, BUYER, expect, open, signIn, test } from './helpers';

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

test('an admin sends an announcement to the people who asked for news', async ({ page, browser }) => {
  const title = `Weekend auctions ${Date.now()}`;

  // The buyer asks for news and offers.
  const buyer = await (await browser.newContext()).newPage();
  await signIn(buyer, BUYER);
  await open(buyer, '/account/notifications');
  const news = buyer.getByRole('switch', { name: /News and offers/ });
  if (!(await news.isChecked())) {
    await news.click();
    await expect(news).toBeEnabled();
  }

  await signIn(page, ADMIN);
  await open(page, '/admin/notifications');
  await page.getByLabel('Title').fill(title);
  await page.getByLabel('Description').fill('Twelve new flats in Pune.\n\nAuctions start on Friday.');
  await page.getByRole('button', { name: 'Add a link' }).click();
  await page.getByLabel('Link 1 text').fill('See them');
  await page.getByLabel('Link 1 address').fill('javascript:alert(1)');
  await page.getByRole('button', { name: 'Send to everyone' }).click();
  await expect(page.getByText(/https:\/\/, or a page on this site/)).toBeVisible();

  await page.getByLabel('Link 1 address').fill('/explore?q=pune');
  // The preview is the email itself, rendered by the server.
  await expect(page.frameLocator('iframe[title="Email preview"]').getByRole('heading', { name: title })).toBeVisible();

  page.once('dialog', (dialog) => dialog.accept());
  await page.getByRole('button', { name: 'Send to everyone' }).click();
  await expect(page.getByText(`Sending “${title}”`)).toBeVisible();

  await expect(async () => {
    await page.reload();
    await expect(page.getByRole('row', { name: new RegExp(`${title}.*Done`) })).toBeVisible({ timeout: 1_000 });
  }).toPass({ timeout: 30_000 });
});
