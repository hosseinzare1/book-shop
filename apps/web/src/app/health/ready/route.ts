import { jwtPublicKeyPem, serviceUrl } from '@/server/config';
import { errorFields, log } from '@/server/log';

export const dynamic = 'force-dynamic';

/**
 * Ready = correctly configured. The services are not checked: when one is down, the site
 * should still open and show an error message for that part only.
 */
export function GET(): Response {
  try {
    jwtPublicKeyPem();
    for (const service of ['user', 'product', 'order', 'payment'] as const) serviceUrl(service);
    return Response.json({ status: 'ok' });
  } catch (error) {
    log('error', 'not ready', errorFields(error));
    return Response.json({ status: 'error' }, { status: 503 });
  }
}
