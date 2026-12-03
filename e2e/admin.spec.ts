import { ADMIN, choose, expect, open, signIn, test } from './helpers';

/** 04 and 09 acceptance: an admin publishes a listing and the public site shows it. */
test('admin creates, publishes and unpublishes a listing', async ({ page }) => {
  const title = `Test flat in Shivajinagar ${Date.now()}`;
  await signIn(page, ADMIN);

  await open(page, '/admin/listings/new');
  await page.getByLabel('Title').fill(title);
  await choose(page, 'Bank', /State Bank/);
  await choose(page, 'City', /^Pune/);
  await page.getByLabel('Description').fill('A two-bedroom flat, third floor.');
  await page.getByRole('button', { name: 'Create draft' }).click();

  await expect(page).toHaveURL(/\/edit$/);
  await expect(page.getByText('Add an auction event that is not cancelled.')).toBeVisible();

  await page.getByLabel('Reserve price (₹)').fill('4500000');
  await page.getByLabel('EMD (₹)').fill('450000');
  await page.getByLabel('Starts (IST)').fill('2030-01-15T11:00');
  await page.getByLabel("Link to the bank's notice").fill('https://example.com/demo-notice/e2e');
  await page.getByRole('button', { name: 'Add auction' }).click();
  await expect(page.getByText('Shown on site')).toBeVisible();

  await page.getByRole('button', { name: 'Publish', exact: true }).click();
  await page.getByRole('link', { name: 'View on site' }).click();
  // The admin page shows the same title and date, so wait for the public one.
  await page.waitForURL((url) => url.pathname.startsWith('/listings/'));
  await expect(page.getByRole('heading', { level: 1 })).toContainText(title);
  // 11:00 as typed, in India time, wherever the server runs.
  await expect(page.getByText(/15 Jan 2030, 11:00/i).first()).toBeVisible();
  const publicUrl = page.url();

  // New listings reach search engines at once, and demonstration ones never do.
  const sitemap = await (await page.request.get('/sitemap.xml')).text();
  expect(sitemap).toContain(new URL(publicUrl).pathname);
  expect(sitemap).not.toContain('flat-in-khed-pune');

  // Changing a published address keeps the old one working.
  await page.goBack();
  const newSlug = `moved-flat-${Date.now()}`;
  await page.getByLabel('Page address').fill(newSlug);
  await page.getByRole('button', { name: 'Save details' }).click();
  await expect(page.getByText('Saved', { exact: true })).toBeVisible();
  const redirect = await page.request.get(publicUrl, { maxRedirects: 0 });
  expect(redirect.status()).toBe(308);
  expect(redirect.headers().location).toContain(`/listings/${newSlug}`);

  page.on('dialog', (dialog) => dialog.accept());
  await page.getByRole('button', { name: 'Unpublish' }).click();
  await expect(page.getByRole('button', { name: 'Publish', exact: true })).toBeVisible();
  expect((await page.request.get(publicUrl)).status()).toBe(404);
});
