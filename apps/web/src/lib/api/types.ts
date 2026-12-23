/** Short names for the generated API types. Import types from here, not from `generated/`. */
import type { components as Order_ } from './generated/order';
import type { components as Product } from './generated/product';
import type { components as User_ } from './generated/user';

export type Page<T> = { items: T[]; page: number; limit: number; total: number };

export type User = User_['schemas']['UserDto'];
export type UserRole = User['role'];

export type Money = Product['schemas']['MoneyDto'];
export type Book = Product['schemas']['BookDto'];
export type CreateBookInput = Omit<Product['schemas']['CreateBookRequest'], 'language' | 'initialStock'> & {
  language?: string;
  initialStock?: number;
};
export type UpdateBookInput = Product['schemas']['UpdateBookRequest'];
export type StockAdjustmentInput = Product['schemas']['StockAdjustmentRequest'];
export type Category = Product['schemas']['CategoryDto'];

export type OrderSummary = Order_['schemas']['SummaryDto'];
export type OrderStatus = OrderSummary['status'];
type OrderDto = Order_['schemas']['OrderDto'];
/** order.yaml describes `country` as an object by mistake; the API returns a string such as "IR". */
export type Order = Omit<OrderDto, 'shippingAddress'> & {
  shippingAddress: Omit<OrderDto['shippingAddress'], 'country'> & { country: string };
};
export type CreateOrderInput = {
  items: { bookId: string; quantity: number }[];
  shippingAddress: Omit<Order_['schemas']['AddressInput'], 'country'>;
  payment: Order_['schemas']['CardInput'];
};
export type PaymentStatus = NonNullable<OrderDto['payment']['status']>;
