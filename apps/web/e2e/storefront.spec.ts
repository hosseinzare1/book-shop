import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { fa } from '../src/messages/fa';
import { problemMessages } from '../src/messages/fa/errors';

const { shop } = fa;

test('browse, log in, declined card, good card, confirmation', async ({ page, request }) => {
  // The test must not depend on Open Library being online.
  await page.route('https://covers.openlibrary.org/**', (route) => route.abort());

  const customer = { email: `${randomUUID()}@example.com`, password: randomUUID(), fullName: 'Playwright Customer' };
  expect((await request.post('/api/auth/register', { data: customer })).status()).toBe(201);

  await test.step('browse: home, search, filter, book', async () => {
    await page.goto('/');
    await expect(page.getByRole('heading', { name: shop.home.title })).toBeVisible();
    await page.getByRole('searchbox').fill('harry');
    await page.getByRole('searchbox').press('Enter');
    await expect(page).toHaveURL(/\/books\?q=harry$/);
    await page.getByRole('checkbox', { name: shop.catalog.inStock }).check();
    await expect(page).toHaveURL(/inStock=true/);
    await page.getByRole('main').getByRole('link', { name: /harry/i }).first().click();
    await page.getByRole('button', { name: shop.book.addToCart }).click();
  });

  await test.step('the cart survives the login', async () => {
    await page.getByRole('link', { name: shop.book.goToCart }).click();
    await page.getByRole('link', { name: shop.cart.checkout }).click();
    await expect(page).toHaveURL(/\/login\?next=%2Fcheckout$/);
    await page.getByLabel(fa.login.email).fill(customer.email);
    await page.getByLabel(fa.login.password).fill(customer.password);
    await page.getByRole('button', { name: fa.login.submit }).click();
    await expect(page).toHaveURL(/\/checkout$/);
  });

  await test.step('a declined card keeps the order, a good card pays it', async () => {
    const t = shop.checkout;
    await expect(page.getByLabel(t.recipientName)).toHaveValue(customer.fullName);
    await page.getByLabel(t.phone).fill('09121234567');
    await page.getByLabel(t.province).fill('تهران');
    await page.getByLabel(t.city).fill('تهران');
    await page.getByRole('textbox', { name: t.line1, exact: true }).fill('خیابان آزادی، پلاک ۱۲');
    await page.getByLabel(t.postalCode).fill('1458889694');
    await page.getByRole('radio', { name: t.cards.declined }).check();
    await page.getByRole('button', { name: t.submit }).click();
    await expect(page.getByText(problemMessages['payment-declined']!)).toBeVisible();

    await page.getByRole('radio', { name: t.cards.success }).check();
    await page.getByRole('button', { name: t.payAgain }).click();
  });

  await expect(page).toHaveURL(/\/checkout\/confirmation\/[0-9a-f-]{36}$/);
  await expect(page.getByRole('heading', { name: shop.confirmation.title })).toBeVisible();
  await expect(page.getByText(fa.statuses.order.CONFIRMED.label, { exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: shop.header.cart('۰') })).toBeVisible();

  await test.step('there is only one order; cancel it, so the copy returns to the stock', async () => {
    const result = await page.evaluate(async () => {
      const orders = await (await fetch('/bff/api/orders')).json();
      const cancel = await fetch(`/bff/api/orders/${orders.items[0].id}/cancel`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: '{}',
      });
      return { total: orders.total, cancelStatus: cancel.status };
    });
    expect(result).toEqual({ total: 1, cancelStatus: 200 });
  });
});
