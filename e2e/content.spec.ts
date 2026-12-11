import { ADMIN, BUYER, choose, DEMO_PASSWORD, expect, open, signIn, test } from './helpers';

const pdf = (name: string) => ({ name, mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n%%EOF') });

test('an admin writes and publishes an article with an image and a PDF', async ({ page, browser }) => {
  const title = `Reading a sale notice ${Date.now()}`;
  page.on('dialog', (dialog) => dialog.accept('A sale notice'));
  await signIn(page, ADMIN);
  await open(page, '/admin/articles/new');

  await page.getByLabel('Title', { exact: false }).first().fill(title);
  await page.getByRole('textbox', { name: /^Description/ }).fill('What each part of a bank sale notice means, in order.');
  const image = { name: 'photo.png', mimeType: 'image/png', buffer: await page.screenshot() };
  await page.getByLabel('Cover image').setInputFiles(image);
  await expect(page.getByRole('img', { name: 'Cover' })).toBeVisible();

  const editor = page.getByRole('textbox', { name: 'Article', exact: true });
  await editor.click();
  await page.getByRole('button', { name: 'Heading', exact: true }).click();
  await page.keyboard.type('The reserve price');
  await page.keyboard.press('Enter');
  await page.keyboard.type('Bids start here. ');
  await page.getByRole('button', { name: 'Bold' }).click();
  await page.keyboard.type('Never below it.');
  await page.getByLabel('Image file').setInputFiles(image);
  await expect(editor.getByRole('img', { name: 'A sale notice' })).toBeVisible();
  await page.getByLabel('PDF to download').setInputFiles(pdf('checklist.pdf'));
  await expect(page.getByText('checklist.pdf')).toBeVisible();
  await page.getByLabel('Search description').fill('A plain guide to bank sale notices.');
  await page.getByRole('button', { name: 'Publish', exact: true }).click();

  const link = page.getByRole('link', { name: 'View on site' });
  await expect(link).toBeVisible();
  const path = (await link.getAttribute('href')) ?? '';

  const visitor = await (await browser.newContext()).newPage();
  await open(visitor, path);
  await expect(visitor.getByRole('heading', { level: 1 })).toHaveText(title);
  await expect(visitor.getByRole('heading', { level: 2, name: 'The reserve price' })).toBeVisible();
  await expect(visitor.locator('strong', { hasText: 'Never below it.' })).toBeVisible();
  const picture = visitor.getByRole('img', { name: 'A sale notice' });
  await picture.scrollIntoViewIfNeeded();
  await expect.poll(() => picture.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
  await expect(visitor.locator('meta[name=description]')).toHaveAttribute('content', 'A plain guide to bank sale notices.');
  await expect(visitor.locator('meta[property="og:image"]').first()).toHaveAttribute('content', /^https?:\/\/.*\/files\//);
  await expect(visitor.locator('meta[name=robots][content*=noindex]')).toHaveCount(0);
  expect(await visitor.locator('script[type="application/ld+json"]').allTextContents().then((all) => all.join())).toContain('BlogPosting');
  const download = visitor.waitForEvent('download');
  await visitor.getByRole('link', { name: 'Download checklist.pdf' }).click();
  expect((await download).suggestedFilename()).toBe('checklist.pdf');

  await page.reload();
  await page.getByRole('button', { name: 'Unpublish' }).click();
  await expect(page.getByRole('button', { name: 'Publish', exact: true })).toBeVisible();
  expect((await visitor.request.get(path)).status()).toBe(404);
});

test('a person applies for a job, and the admin answers', async ({ page, browser }) => {
  const title = `Field Officer ${Date.now()}`;
  await signIn(page, ADMIN);
  await open(page, '/admin/jobs/new');
  await page.getByLabel('Title', { exact: false }).first().fill(title);
  await page.getByRole('textbox', { name: /^Description/ }).fill('Visit properties before an auction and report on them.');
  await page.getByLabel('City').fill('Nashik');
  await choose(page, 'State', 'Maharashtra');
  await page.getByRole('textbox', { name: 'About the job' }).fill('You will visit two properties a day.');
  await page.getByRole('button', { name: 'Publish', exact: true }).click();
  const path = (await page.getByRole('link', { name: 'View on site' }).getAttribute('href')) ?? '';

  // A new account each run: one person may apply only once.
  const applicant = await (await browser.newContext({ extraHTTPHeaders: { 'x-real-ip': `10.9.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}` } })).newPage();
  const name = `Ravi Patil ${String.fromCharCode(65 + Math.floor(Math.random() * 26))}`;
  await open(applicant, '/sign-up');
  await applicant.getByLabel('Full name').fill(name);
  await applicant.getByLabel('Email address').fill(`ravi${Date.now()}@demo.example`);
  await applicant.getByLabel('Mobile number').fill('9876543210');
  await choose(applicant, 'State', 'Maharashtra');
  await applicant.getByLabel('City').fill('Pune');
  await applicant.locator('input[name=password]').fill(DEMO_PASSWORD);
  await applicant.locator('input[name=confirmPassword]').fill(DEMO_PASSWORD);
  await applicant.locator('input[name=acceptTerms]').check();
  await applicant.getByRole('button', { name: 'Create account' }).click();
  await expect(applicant.getByRole('heading', { name: /^Welcome/ })).toBeVisible();

  await open(applicant, path);
  expect((await applicant.locator('script[type="application/ld+json"]').allTextContents()).join()).toContain('JobPosting');
  await applicant.getByLabel('Mobile number').fill('9876543210');
  await applicant.getByRole('button', { name: 'Send application' }).click();
  await expect(applicant.getByText('Add your CV as a PDF')).toBeVisible();
  await applicant.getByLabel('Your CV').setInputFiles({ ...pdf('cv.pdf'), buffer: Buffer.from('<script>alert(1)</script>') });
  await expect(applicant.getByRole('alert').filter({ hasText: /PDF/ })).toBeVisible();
  await applicant.getByLabel('Your CV').setInputFiles(pdf('cv.pdf'));
  await expect(applicant.getByText('cv.pdf')).toBeVisible();
  await applicant.getByRole('button', { name: 'Send application' }).click();
  await expect(applicant.getByRole('heading', { name: 'Application sent' })).toBeVisible();

  await open(page, '/admin/applications');
  const cv = await page.getByRole('link', { name: 'Download CV' }).first().getAttribute('href');
  expect((await page.request.get(cv ?? '')).status()).toBe(200);
  const stranger = await browser.newContext();
  expect((await stranger.request.get(`http://localhost:3001${cv}`)).status()).toBe(404);
  await choose(page, `Status of ${name}`, 'Shortlisted');
  await page.getByRole('button', { name: 'Save' }).first().click();
  await expect(page.getByText('Saved', { exact: true })).toBeVisible();

  await open(applicant, '/account/applications');
  await expect(applicant.getByText('Shortlisted')).toBeVisible();
  await open(applicant, path);
  await expect(applicant.getByRole('heading', { name: 'You have applied' })).toBeVisible();
});

test('a signed-out visitor is asked to sign in before applying', async ({ page }) => {
  await open(page, '/careers');
  await page.getByRole('link', { name: 'Frontend Engineer' }).click();
  // Dummy jobs stay out of search engines.
  await expect(page.locator('meta[name=robots]')).toHaveAttribute('content', /noindex/);
  await page.getByRole('link', { name: 'Sign in to apply' }).click();
  await page.getByLabel('Email address').fill(BUYER);
  await page.locator('input[name=password]').fill(DEMO_PASSWORD);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/careers\/frontend-engineer$/);
  await expect(page.getByRole('heading', { name: 'Apply for this job' })).toBeVisible();
});

test('a message from the contact page reaches the admin', async ({ page, browser }) => {
  const message = `Is the Pune flat still for sale? ${Date.now()}`;
  await open(page, '/contact');
  await page.getByRole('button', { name: 'Send message' }).click();
  await expect(page.getByText('Write at least a sentence')).toBeVisible();
  await page.getByLabel('Full name').fill('Meera Shah');
  await page.getByLabel('Email address').fill('meera@demo.example');
  await page.getByRole('textbox', { name: /^Message/ }).fill(message);
  await page.getByRole('button', { name: 'Send message' }).click();
  await expect(page.getByRole('heading', { name: 'Message sent' })).toBeVisible();

  const admin = await (await browser.newContext()).newPage();
  await signIn(admin, ADMIN);
  await open(admin, '/admin/messages');
  const card = admin.locator('main div').filter({ has: admin.getByRole('heading', { name: /^Meera Shah/ }), hasText: message }).last();
  await card.getByRole('button', { name: 'Mark as replied' }).click();
  await expect(card.getByRole('button', { name: 'Mark as new' })).toBeVisible();
});

test('case studies have their own section', async ({ page }) => {
  await open(page, '/case-studies');
  await page.getByRole('link', { name: 'Example: buying a first home at a bank auction' }).click();
  await expect(page).toHaveURL(/\/case-studies\//);
  await expect(page.getByText('This is an invented example, not a real customer.', { exact: false })).toBeVisible();
  expect((await page.request.get('/blog/example-first-home-at-a-bank-auction')).status()).toBe(404);
});
