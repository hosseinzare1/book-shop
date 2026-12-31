/** Short names for the generated API types. Import types from here, not from `generated/`. */
import type { components as Notification_ } from './generated/notification';
import type { components as Order_ } from './generated/order';
import type { components as Payment_ } from './generated/payment';
import type { components as Product } from './generated/product';
import type { components as User_ } from './generated/user';

export type Page<T> = { items: T[]; page: number; limit: number; total: number };

export type User = User_['schemas']['UserDto'];
export type UserRole = User['role'];
export type UpdateProfileInput = User_['schemas']['UpdateProfileRequest'];
export type ChangePasswordInput = User_['schemas']['ChangePasswordRequest'];
export type Address = User_['schemas']['AddressDto'];
/** The API has defaults for the other two fields: country IR, and the first address becomes the default. */
export type AddressInput = Omit<User_['schemas']['AddressInput'], 'country' | 'isDefault'>;
export type AddressPatch = User_['schemas']['AddressPatch'];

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
export type OrderStats = Order_['schemas']['StatsDto'];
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

export type Notification = Notification_['schemas']['NotificationDto'];
export type NotificationStatus = Notification['status'];
export type NotificationChannel = Notification['channel'];
export type NotificationEvent = Notification['eventType'];

export type Simulation = Payment_['schemas']['SimulationView'];
export type SimulationMode = Simulation['mode'];
export type SimulationInput = Payment_['schemas']['SimulationUpdate'];
