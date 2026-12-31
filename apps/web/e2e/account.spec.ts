import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { fa } from '../src/messages/fa';

const { order: t, orders } = fa.account;

test('open a declined order from an email link, log in, pay it again, cancel it', async ({ page, request }) => {
  const customer = { email: `${randomUUID()}@example.com`, password: randomUUID(), fullName: 'Playwright Customer' };
  const registered = await request.post('/api/auth/register', { data: customer });
  expect(registered.status()).toBe(201);
  const headers = { authorization: `Bearer ${(await registered.json()).accessToken}` };

  const books = await (await request.get('/api/books?inStock=true&limit=1')).json();
  const declined = await request.post('/api/orders', {
    headers: { ...headers, 'idempotency-key': randomUUID() },
    data: {
      items: [{ bookId: books.items[0].id, quantity: 1 }],
      shippingAddress: {
        recipientName: 'Playwright Customer',
        phone: '+989121234567',
        province: 'تهران',
        city: 'تهران',
        line1: 'خیابان آزادی، پلاک ۱۲',
        postalCode: '1458889694',
      },
      payment: { method: 'card', cardNumber: '4000000000000002' },
    },
  });
  expect(declined.status()).toBe(402);
  const { orderId } = await declined.json();

  await test.step('the link asks for a login and then opens the order', async () => {
    await page.goto(`/orders/${orderId}`);
    await expect(page).toHaveURL(/\/login\?next=/);
    await page.getByLabel(fa.login.email).fill(customer.email);
    await page.getByLabel(fa.login.password).fill(customer.password);
    await page.getByRole('button', { name: fa.login.submit }).click();
    await expect(page).toHaveURL(new RegExp(`/orders/${orderId}$`));
    await expect(page.getByText(fa.orders.reasons.card_declined!)).toBeVisible();
  });

  await test.step('pay again, then cancel', async () => {
    await page.getByRole('radio', { name: fa.shop.checkout.cards.success }).check();
    await page.getByRole('button', { name: t.payAgain }).click();
    await expect(page.getByText(fa.statuses.payment.SUCCEEDED.label, { exact: true })).toBeVisible();

    await page.getByRole('button', { name: t.cancel }).click();
    await page.getByRole('button', { name: t.confirmCancel.confirm }).click();
    await expect(page.getByText(fa.orders.reasons.cancelled_by_customer!)).toBeVisible();
    await expect(page.getByText(fa.statuses.payment.REFUNDED.label, { exact: true })).toBeVisible();
  });

  await test.step('the order list shows this one order', async () => {
    await page.getByRole('button', { name: fa.account.menu }).click();
    await page.getByRole('menuitem', { name: orders.title }).click();
    await expect(page).toHaveURL(/\/orders$/);
    await expect(page.getByRole('list', { name: orders.title }).getByRole('listitem')).toHaveCount(1);
    await expect(page.getByRole('link', { name: orderId.slice(0, 8) })).toBeVisible();
  });
});
