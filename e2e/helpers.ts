import { expect, test as base, type Page } from '@playwright/test';

/**
 * Each test comes from its own address. Sign-up allows three accounts an hour from one,
 * which is right for visitors and would fail the fourth run of this suite.
 */
export const test = base.extend({
  extraHTTPHeaders: async ({}, use) => {
    const part = () => Math.floor(Math.random() * 254) + 1;
    await use({ 'x-real-ip': `10.${part()}.${part()}.${part()}` });
  },
});

export { expect };

/** Accounts and password from `src/db/demo-database.ts`. */
export const DEMO_PASSWORD = 'bank-seal-demo';
export const ADMIN = 'admin@demo.example';
export const BUYER = 'buyer@demo.example';

/**
 * Go to a page and wait for its script. Selects and forms do nothing until then, and a test
 * types far sooner after a page appears than a person does.
 */
export async function open(page: Page, path: string): Promise<void> {
  await page.goto(path);
  await page.waitForLoadState('networkidle');
}

export async function signIn(page: Page, email: string): Promise<void> {
  await open(page, '/sign-in');
  await page.getByLabel('Email address').fill(email);
  await page.locator('input[name=password]').fill(DEMO_PASSWORD);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).not.toHaveURL(/sign-in/);
}

/** Choose an option in one of our Radix selects. */
export async function choose(page: Page, label: string, option: string | RegExp): Promise<void> {
  await page.getByRole('combobox', { name: new RegExp(`^${label}`) }).click();
  await page.getByRole('option', { name: option }).first().click();
}
