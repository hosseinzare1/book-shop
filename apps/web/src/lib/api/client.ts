import createClient from 'openapi-fetch';
import { ApiError, toApiError } from '@/lib/problem/problem';
import type { paths as NotificationPaths } from './generated/notification';
import type { paths as OrderPaths } from './generated/order';
import type { paths as PaymentPaths } from './generated/payment';
import type { paths as ProductPaths } from './generated/product';
import type { paths as UserPaths } from './generated/user';

/** The browser only talks to our own server (the BFF), which adds the access token. */
const options = { baseUrl: '/bff/api', fetch: (request: Request) => globalThis.fetch(request) };

export const userApi = createClient<UserPaths>(options);
export const productApi = createClient<ProductPaths>(options);
export const orderApi = createClient<OrderPaths>(options);
export const paymentApi = createClient<PaymentPaths>(options);
export const notificationApi = createClient<NotificationPaths>(options);

type Result<T> = { data?: T; error?: unknown; response: Response };

/** Returns the response body, or throws an ApiError. */
export async function unwrap<T>(call: Promise<Result<T>>): Promise<T> {
  let result: Result<T>;
  try {
    result = await call;
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error;
    throw new ApiError('network-error', 0);
  }
  if (!result.response.ok) throw toApiError(result.error, result.response.status);
  return result.data as T;
}
