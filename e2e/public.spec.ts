import { expect, test } from './helpers';

/** Linked from the footer, but waiting for the owner's own details. Remove each as it is built. */
const NOT_WRITTEN_YET = ['/about', '/careers', '/case-studies', '/contact'];

test('every internal link leads somewhere, and no two pages share a title', async ({ page }) => {
  test.setTimeout(300_000);
  const seen = new Set(['/']);
  const queue = ['/'];
  const broken: string[] = [];
  const titles = new Map<string, string>();

  while (queue.length > 0) {
    const path = queue.shift() as string;
    const response = await page.request.get(path);
    if (response.status() >= 400) {
      broken.push(path);
      continue;
    }
    const html = await response.text();

    // Only pages that search engines list under their own address must have their own title.
    const canonical = html.match(/<link rel="canonical" href="https?:\/\/[^/"]+([^"]*)"/)?.[1];
    const listed = !/<meta name="robots" content="noindex/.test(html) && (canonical || '/') === path;
    if (listed) {
      const title = html.match(/<title>(.*?)<\/title>/)?.[1] ?? '';
      expect(titles.get(title), `${path} has the same title as another page: ${title}`).toBeUndefined();
      titles.set(title, path);
    }

    // Filtered and paged lists are the same page again; following them all would never end.
    if (path.includes('?')) continue;
    for (const [, href] of html.matchAll(/<a [^>]*href="(\/[^"#]*)/g)) {
      const link = (href ?? '').replaceAll('&amp;', '&');
      if (!link || seen.has(link) || (link.startsWith('/listings/') && seen.size > 150)) continue;
      seen.add(link);
      queue.push(link);
    }
  }

  expect(seen.size).toBeGreaterThan(100);
  expect(broken.sort()).toEqual(NOT_WRITTEN_YET);
});

test('bank and city pages describe their own auctions', async ({ page }) => {
  await page.goto('/banks');
  await page.getByRole('link', { name: /Canara Bank/ }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/Canara Bank auctions/);
  await expect(page.getByText(/auctions from Canara Bank are open for bidding, with reserve prices from ₹/)).toBeVisible();
  await expect(page.locator('link[rel=canonical]')).toHaveAttribute('href', /\/banks\/canara-bank$/);

  await page.goto('/cities/surat');
  await expect(page.getByText(/auctions in Surat are open for bidding/)).toBeVisible();
  expect((await page.request.get('/cities/atlantis')).status()).toBe(404);
});

test('filtered searches and demonstration listings stay out of search engines', async ({ page }) => {
  await page.goto('/explore');
  await expect(page.locator('link[rel=canonical]')).toHaveAttribute('href', /\/explore$/);
  await page.goto('/explore?city=pune');
  await expect(page.locator('meta[name=robots]')).toHaveAttribute('content', /noindex/);
  await page.getByRole('link', { name: 'View Auction' }).first().click();
  await expect(page).toHaveURL(/\/listings\//);
  await expect(page.locator('meta[name=robots]')).toHaveAttribute('content', /noindex/);
  await expect(page.locator('meta[property="og:image"]')).toHaveCount(1);
});
