import { BUYER, choose, DEMO_PASSWORD, expect, open, signIn, test } from './helpers';

/** 05 and 09 acceptance: register → save → account → alerts → sign out. */
test('a new user saves a property and sets up alerts', async ({ page }) => {
  await open(page, '/sign-up');
  await page.getByLabel('Full name').fill('Asha Rao');
  await page.getByLabel('Email address').fill(`asha${Date.now()}@demo.example`);
  await page.getByLabel('Mobile number').fill('9876543210');
  await choose(page, 'State', 'Maharashtra');
  await page.getByLabel('City').fill('Pune');
  await page.locator('input[name=password]').fill(DEMO_PASSWORD);
  await page.locator('input[name=confirmPassword]').fill(DEMO_PASSWORD);
  await page.locator('input[name=acceptTerms]').check();
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByRole('heading', { name: 'Welcome, Asha' })).toBeVisible();
  await expect(page.getByText('Confirm your email address')).toBeVisible();

  await open(page, '/explore?city=pune');
  const save = page.getByRole('button', { name: /^Save Flat/ }).first();
  const title = ((await save.getAttribute('aria-label')) ?? '').replace('Save ', '');
  const stored = page.waitForResponse((response) => response.url().endsWith('/api/me/saved-listings'));
  await save.click();
  await expect(save).toHaveAttribute('aria-pressed', 'true');
  expect((await stored).status()).toBe(201);

  await page.getByRole('link', { name: 'Save this search' }).click();
  await page.getByLabel('Name this search').fill('Pune');
  await page.getByLabel('Email me new auctions that match').check();
  await page.getByRole('button', { name: 'Save search' }).click();
  await expect(page.getByText('Daily email')).toBeVisible();

  await page.getByRole('link', { name: 'Notifications' }).click();
  const reminders = page.getByRole('switch', { name: /Auction reminders/ });
  await expect(reminders).not.toBeChecked();
  await reminders.click();
  await expect(reminders).toBeEnabled();
  await page.reload();
  await expect(reminders).toBeChecked();

  await page.getByRole('link', { name: 'Saved properties' }).first().click();
  const removed = page.waitForResponse((response) => response.request().method() === 'DELETE');
  await page.getByRole('button', { name: `Save ${title}`, pressed: true }).click();
  await removed;
  await page.reload();
  await expect(page.getByText('Properties you save will appear here')).toBeVisible();

  await page.getByRole('button', { name: /Asha Rao/ }).click();
  await page.getByRole('menuitem', { name: 'Sign out' }).click();
  await expect(page.getByRole('link', { name: 'Sign in' })).toBeVisible();
  await open(page, '/account');
  await expect(page).toHaveURL(/\/sign-in\?next=%2Faccount/);
});

test('saving while signed out leads to sign-in and back to the same property', async ({ page }) => {
  await open(page, '/explore?category=residential-auctions');
  await page.getByRole('button', { name: /^Save / }).first().click();
  await expect(page).toHaveURL(/sign-in\?next=%2Flistings%2F/);
  await page.getByLabel('Email address').fill(BUYER);
  await page.locator('input[name=password]').fill(DEMO_PASSWORD);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/listings\//);
});

test('explore filters are in the URL and survive Back', async ({ page }) => {
  await open(page, '/explore');
  await page.getByText('Price and auction status').click();
  await page.getByLabel('Maximum reserve price').fill('3000000');
  await choose(page, 'Filter by bank', 'Canara Bank');
  await page.getByRole('button', { name: 'Search', exact: true }).click();
  await expect(page).toHaveURL(/maxReserveInr=3000000/);
  await expect(page).toHaveURL(/bank=canara-bank/);
  const filtered = await page.getByRole('heading', { level: 1 }).textContent();
  await page.goBack();
  await expect(page.getByRole('heading', { level: 1 })).not.toHaveText(filtered ?? '');
});

test('settings change the name and list this device', async ({ page }) => {
  await signIn(page, BUYER);
  await open(page, '/account/settings');
  await page.getByLabel('Full name').fill('Demo Buyer Two');
  await page.getByRole('button', { name: 'Save details' }).click();
  await expect(page.getByText('Saved', { exact: true })).toBeVisible();
  await expect(page.getByText('This device')).toBeVisible();
});

test('a security cookie signed with another key is replaced, not refused', async ({ page, context }) => {
  // Left by another site on localhost, or from before CSRF_SECRET was changed.
  await context.addCookies([{ name: 'bs.csrf', value: 'stale.signature', domain: 'localhost', path: '/' }]);
  await signIn(page, BUYER);
});
