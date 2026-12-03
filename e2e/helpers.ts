import { expect, type Page } from '@playwright/test';

/** Accounts and password from `src/db/demo-database.ts`. */
export const DEMO_PASSWORD = 'bank-seal-demo';
export const ADMIN = 'admin@demo.example';
export const BUYER = 'buyer@demo.example';

export async function signIn(page: Page, email: string): Promise<void> {
  await page.goto('/sign-in');
  // The form needs its script: before hydration a submit would be a plain page load.
  await page.waitForLoadState('networkidle');
  await page.getByLabel('Email address').fill(email);
  await page.getByLabel('Password', { exact: true }).or(page.locator('input[name=password]')).first().fill(DEMO_PASSWORD);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).not.toHaveURL(/sign-in/);
}

/** Choose an option in one of our Radix selects. */
export async function choose(page: Page, label: string, option: string | RegExp): Promise<void> {
  await page.getByRole('combobox', { name: new RegExp(`^${label}`) }).click();
  await page.getByRole('option', { name: option }).first().click();
}
