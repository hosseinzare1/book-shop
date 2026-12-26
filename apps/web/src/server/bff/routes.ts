import type { ServiceName } from '../config';

export type Access = 'public' | 'user' | 'admin';
export type BffRoute = { service: ServiceName; access: Access };

const isRead = (method: string) => method === 'GET' || method === 'HEAD';

/**
 * The only API paths the browser can reach through /bff/api, and who may use them.
 * Same prefixes as the gateway (docs/architecture/services.md). `/auth/*` is missing on
 * purpose: its answers contain tokens, so only /bff/auth/* may call it.
 */
export function findRoute(method: string, segments: string[]): BffRoute | null {
  // Dots and slashes inside a segment could change the path the service sees.
  if (segments.some((s) => s === '' || s === '.' || s === '..' || /[/\\]/.test(s))) return null;

  const [first, second] = segments;
  switch (first) {
    case 'books':
      return { service: 'product', access: isRead(method) ? 'public' : 'admin' };
    case 'categories':
      return isRead(method) ? { service: 'product', access: 'public' } : null;
    case 'users':
      return { service: 'user', access: 'user' };
    case 'orders':
      return { service: 'order', access: 'user' };
    case 'payments':
      return { service: 'payment', access: 'user' };
    case 'notifications':
      return isRead(method) && second === 'me' ? { service: 'notification', access: 'user' } : null;
    case 'admin':
      if (second === 'users') return { service: 'user', access: 'admin' };
      if (second === 'orders') return { service: 'order', access: 'admin' };
      if (second === 'notifications') return { service: 'notification', access: 'admin' };
      if (second === 'simulation') return { service: 'payment', access: 'admin' };
      return null;
    default:
      return null;
  }
}
