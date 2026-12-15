import { ArgumentsHost, BadRequestException, NotFoundException, PayloadTooLargeException } from '@nestjs/common';
import { Problems } from './problem';
import { ProblemFilter } from './problem.filter';

function run(exception: unknown) {
  const res = {
    statusCode: 0,
    headers: {} as Record<string, string>,
    body: '',
    contentType: '',
    getHeader: () => undefined,
    setHeader(k: string, v: string) {
      this.headers[k] = v;
    },
    status(code: number) {
      this.statusCode = code;
      return this;
    },
    type(t: string) {
      this.contentType = t;
      return this;
    },
    send(b: string) {
      this.body = b;
      return this;
    },
  };
  const req = { id: 'req-1', originalUrl: '/auth/login?x=1', url: '/auth/login' };
  const host = { switchToHttp: () => ({ getRequest: () => req, getResponse: () => res }) } as unknown as ArgumentsHost;
  new ProblemFilter().catch(exception, host);
  return { res, body: JSON.parse(res.body) as Record<string, unknown> };
}

describe('ProblemFilter', () => {
  it('renders a ProblemException with instance, requestId and headers', () => {
    const { res, body } = run(Problems.rateLimited(42));
    expect(res.statusCode).toBe(429);
    expect(res.contentType).toBe('application/problem+json');
    expect(res.headers['Retry-After']).toBe('42');
    expect(body).toMatchObject({
      type: 'https://bookshop.example/problems/rate-limited',
      status: 429,
      instance: '/auth/login',
      requestId: 'req-1',
    });
  });

  it('maps framework HTTP errors to the catalogue slugs', () => {
    expect(run(new NotFoundException('Cannot GET /nope')).body).toMatchObject({ type: expect.stringMatching(/not-found$/), status: 404 });
    expect(run(new BadRequestException('bad')).body).toMatchObject({ type: expect.stringMatching(/malformed-request$/) });
    expect(run(new PayloadTooLargeException()).body).toMatchObject({ type: 'about:blank', title: 'Payload Too Large', status: 413 });
  });

  it('maps body-parser JSON errors to malformed-request', () => {
    const err = Object.assign(new SyntaxError('Unexpected token'), { type: 'entity.parse.failed', status: 400 });
    expect(run(err).body).toMatchObject({ status: 400, detail: 'Request body is not valid JSON.' });
  });

  it('hides unknown errors behind a generic 500', () => {
    const { res, body } = run(new Error('relation "users" does not exist'));
    expect(res.statusCode).toBe(500);
    expect(body.type).toBe('https://bookshop.example/problems/internal-error');
    expect(JSON.stringify(body)).not.toContain('relation');
  });
});
