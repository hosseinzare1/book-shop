import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Providers } from '@/app/providers';
import { useCart } from '@/features/cart/cart-store';
import { Checkout } from '@/features/checkout/checkout';
import { checkoutSchema } from '@/features/checkout/checkout-schema';
import { fa } from '@/messages/fa';
import { fieldErrorMessages, problemMessages } from '@/messages/fa/errors';
import type { Address } from '@/lib/api/types';
import { address, book, order, problem } from './shop-data';

const replace = vi.hoisted(() => vi.fn());
vi.mock('next/navigation', () => ({ useRouter: () => ({ replace }) }));

const t = fa.shop.checkout;
type Sent = { path: string; key: string | null; body: { payment: { cardNumber: string }; shippingAddress?: object } };
let sent: Sent[];
let answers: (() => Response)[];
let savedAddresses: Address[];

beforeEach(() => {
  sent = [];
  answers = [];
  savedAddresses = [];
  replace.mockReset();
  useCart.setState({ items: [{ bookId: 'a', quantity: 2 }] });
  vi.stubGlobal('fetch', vi.fn(async (request: Request) => {
    const path = new URL(request.url).pathname.replace('/bff/api', '');
    if (path.startsWith('/books/')) return Response.json(book('a'));
    if (path === '/users/me/addresses') return Response.json({ items: savedAddresses });
    if (request.method === 'POST') {
      sent.push({ path, key: request.headers.get('idempotency-key'), body: await request.json() });
    }
    return answers.shift()!();
  }));
});
afterEach(() => vi.unstubAllGlobals());

async function openAndFill() {
  render(<Checkout userName="Sara Ahmadi" />, { wrapper: Providers });
  await userEvent.type(await screen.findByLabelText(t.phone), '۰۹۱۲ ۱۲۳ ۴۵۶۷');
  await userEvent.type(screen.getByLabelText(t.province), 'تهران');
  await userEvent.type(screen.getByLabelText(t.city), 'تهران');
  await userEvent.type(screen.getByLabelText(t.line1), 'خیابان آزادی');
  await userEvent.type(screen.getByLabelText(t.postalCode), '۱۴۵۸۸۸۹۶۹۴');
}
const click = (name: string) => userEvent.click(screen.getByRole('button', { name }));
const choose = (label: string) => userEvent.click(screen.getByRole('radio', { name: new RegExp(label) }));
const confirmed = () => vi.waitFor(() => expect(replace).toHaveBeenCalledWith('/checkout/confirmation/order-1'));

it('checks the address before calling the server', async () => {
  render(<Checkout userName="Sara Ahmadi" />, { wrapper: Providers });
  await userEvent.click(await screen.findByRole('button', { name: t.submit }));
  expect(await screen.findAllByText(fieldErrorMessages.required!)).toHaveLength(5);
  expect(sent).toEqual([]);
});

it('sends the order in the format of the API, empties the cart and opens the confirmation', async () => {
  answers = [() => Response.json(order('CONFIRMED'), { status: 201 })];
  await openAndFill();
  await click(t.submit);
  await confirmed();
  expect(sent[0]!.path).toBe('/orders');
  expect(sent[0]!.key).toMatch(/^[\w-]{36}$/);
  expect(sent[0]!.body).toEqual({
    items: [{ bookId: 'a', quantity: 2 }],
    shippingAddress: {
      recipientName: 'Sara Ahmadi',
      phone: '+989121234567',
      province: 'تهران',
      city: 'تهران',
      line1: 'خیابان آزادی',
      postalCode: '1458889694',
    },
    payment: { method: 'card', cardNumber: '4242424242424242' },
  });
  expect(useCart.getState().items).toEqual([]);
});

it('fills the form with a saved address', async () => {
  savedAddresses = [address('home', { isDefault: true }), address('work', { city: 'مرودشت', line2: 'واحد ۴' })];
  answers = [() => Response.json(order('CONFIRMED'), { status: 201 })];
  render(<Checkout userName="Sara Ahmadi" />, { wrapper: Providers });
  await userEvent.click(await screen.findByRole('combobox', { name: fa.account.addresses.choose }));
  await userEvent.click(await screen.findByRole('option', { name: /مرودشت/ }));
  await click(t.submit);
  await confirmed();
  expect(sent[0]!.body.shippingAddress).toEqual({
    recipientName: 'Ali Rezaei',
    phone: '+989351234567',
    province: 'فارس',
    city: 'مرودشت',
    line1: 'خیابان زند',
    line2: 'واحد ۴',
    postalCode: '7134567890',
  });
});

it('pays the same order again with another card after a declined card', async () => {
  answers = [() => problem('payment-declined', 402, { orderId: 'order-1' }), () => Response.json(order('CONFIRMED'))];
  await openAndFill();
  await choose(t.cards.declined);
  await click(t.submit);
  expect(await screen.findByText(problemMessages['payment-declined']!)).toBeInTheDocument();
  expect(useCart.getState().items).toHaveLength(1);

  await choose(t.cards.success);
  await click(t.payAgain);
  await confirmed();
  expect(sent.map(({ path }) => path)).toEqual(['/orders', '/orders/order-1/pay']);
  expect(sent[1]!.body).toEqual({ payment: { method: 'card', cardNumber: '4242424242424242' } });
});

it('starts a new order when the address changed after a declined card', async () => {
  answers = [() => problem('payment-declined', 402, { orderId: 'order-1' }), () => Response.json(order('CONFIRMED'))];
  await openAndFill();
  await click(t.submit);
  await screen.findByText(t.orderSaved);
  await userEvent.type(screen.getByLabelText(t.line2), '4');
  await click(t.payAgain);
  await confirmed();
  expect(sent.map(({ path }) => path)).toEqual(['/orders', '/orders']);
  expect(sent[1]!.key).not.toBe(sent[0]!.key);
});

it('locks the form and repeats exactly the same request when the answer was lost', async () => {
  answers = [() => problem('service-unavailable', 503), () => Response.json(order('CONFIRMED'))];
  await openAndFill();
  await click(t.submit);
  expect(await screen.findByText(t.uncertain)).toBeInTheDocument();
  expect(screen.getByLabelText(t.city)).toBeDisabled();
  await click(t.checkAgain);
  await confirmed();
  expect(sent[1]).toEqual(sent[0]);
});

it('finds out that a lost second payment had worked', async () => {
  answers = [
    () => problem('payment-declined', 402, { orderId: 'order-1' }),
    () => problem('service-unavailable', 503),
    () => problem('invalid-status-transition', 409, { orderId: 'order-1' }),
    () => Response.json(order('CONFIRMED')), // GET /orders/order-1
  ];
  await openAndFill();
  await click(t.submit);
  await screen.findByText(t.orderSaved);
  await click(t.payAgain);
  await screen.findByText(t.uncertain);
  await click(t.checkAgain);
  await confirmed();
  expect(sent.map(({ path }) => path)).toEqual(['/orders', '/orders/order-1/pay', '/orders/order-1/pay']);
});

describe('a repeated request returns an order that had failed', () => {
  it.each([
    [order('PAYMENT_FAILED', { payment: 'DECLINED' }), 'payment-declined', t.payAgain],
    [order('PAYMENT_FAILED', { payment: 'FAILED' }), 'payment-unavailable', t.payAgain],
    [order('REJECTED', { reason: 'out_of_stock' }), 'out-of-stock', t.submit],
    [order('CANCELLED'), 'product-unavailable', t.submit],
    [order('STOCK_RESERVED'), 'request-in-progress', t.checkAgain],
  ])('$status: shows %s', async (saved, slug, button) => {
    answers = [() => Response.json(saved)];
    await openAndFill();
    await click(t.submit);
    expect(await screen.findByText(problemMessages[slug]!)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: button })).toBeEnabled();
    expect(replace).not.toHaveBeenCalled();
  });
});

it('shows field errors of the API next to the address field', async () => {
  answers = [() => problem('validation-error', 422, { errors: [{ field: 'shippingAddress.city', code: 'too_long', message: 'English' }] })];
  await openAndFill();
  await click(t.submit);
  expect(await screen.findByText(fieldErrorMessages.too_long!)).toBeInTheDocument();
});

it.each(['09121234567', '989121234567', '+98 912 123 4567', '00989121234567', '9121234567'])('accepts the phone %s', (phone) => {
  expect(checkoutSchema.shape.phone.parse(phone)).toBe('+989121234567');
});

it.each(['02112345678', '0912123456', 'abc'])('refuses the phone %s', (phone) => {
  expect(checkoutSchema.shape.phone.safeParse(phone).success).toBe(false);
});
