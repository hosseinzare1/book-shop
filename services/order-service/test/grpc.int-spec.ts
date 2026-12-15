import { join } from 'node:path';
import { ServerUnaryCall, sendUnaryData, Server, ServerCredentials, ServiceDefinition, status } from '@grpc/grpc-js';
import { loadSync } from '@grpc/proto-loader';
import { Gauge } from '@prometheus-io/client';
import { MetricsService } from '../src/common/metrics/metrics.service';
import { AppConfig } from '../src/config/config';
import { Downstream, policy } from '../src/grpc/downstream';

jest.setTimeout(30000);

it('opens only after five exhausted calls, skips work and probes again after cooldown', async () => {
  const gauge = new Gauge<'target'>({ name: 'breaker', help: 'state', labelNames: ['target'], registers: [] });
  const state = async () => (await gauge.get()).values[0].value;
  const run = policy('payment', gauge, 100);
  const fail = jest.fn().mockRejectedValue({ code: status.UNAVAILABLE });
  for (let i = 0; i < 5; i++) await expect(run(fail)).rejects.toMatchObject({ code: status.UNAVAILABLE });
  expect(await state()).toBe(1);
  await expect(run(fail)).rejects.toThrow();
  expect(fail).toHaveBeenCalledTimes(15);
  await new Promise((resolve) => setTimeout(resolve, 120));
  await run(async () => expect(await state()).toBe(2));
  expect(await state()).toBe(0);
});

describe('real gRPC transport', () => {
  const server = new Server();
  const protoDir = join(__dirname, '../../../proto');
  const hits: string[] = [];
  let rpc: Downstream;
  let mode: 'transient' | 'hang' | 'decline';
  const request = { orderId: 'o', userId: 'u', amount: { amountMinor: 120, currency: 'IRR' },
    method: 1, cardNumber: '4242424242424242', idempotencyKey: 'o:1' };

  beforeAll(async () => {
    const schema = loadSync(join(protoDir, 'payment/v1/payment.proto'));
    server.addService(schema['payment.v1.PaymentService'] as ServiceDefinition, {
      processPayment(call: ServerUnaryCall<typeof request, unknown>, callback: sendUnaryData<unknown>) {
        hits.push(call.request.idempotencyKey + ':' + call.metadata.get('x-request-id')[0]);
        if (mode === 'hang') return;
        if (mode === 'decline') return callback({ code: status.FAILED_PRECONDITION });
        if (hits.length < 3) return callback({ code: status.UNAVAILABLE });
        callback(null, { payment: { status: 2, paymentId: 'p' } });
      },
    });
    const port = await new Promise<number>((resolve, reject) =>
      server.bindAsync('127.0.0.1:0', ServerCredentials.createInsecure(), (err, p) => err ? reject(err) : resolve(p)));
    const payment = '127.0.0.1:' + port;
    rpc = new Downstream({ grpc: { protoDir, payment, product: payment } } as AppConfig, new MetricsService());
  });

  afterAll(() => { rpc?.onModuleDestroy(); server.forceShutdown(); });
  beforeEach(() => { hits.length = 0; });

  it('retries twice with the same key and metadata', async () => {
    mode = 'transient';
    await expect(rpc.charge(request, 'r')).resolves.toMatchObject({ payment: { paymentId: 'p' } });
    expect(hits).toEqual(['o:1:r', 'o:1:r', 'o:1:r']);
  });

  it('does not retry a decline', async () => {
    mode = 'decline';
    await expect(rpc.charge(request, 'r')).rejects.toMatchObject({ code: status.FAILED_PRECONDITION });
    expect(hits).toHaveLength(1);
  });

  it('waits for a restarted server within the deadline instead of exhausting retries immediately', async () => {
    const bind = (target: Server, address: string) => new Promise<number>((resolve, reject) =>
      target.bindAsync(address, ServerCredentials.createInsecure(), (err, port) => err ? reject(err) : resolve(port)));
    const temporary = new Server();
    const address = '127.0.0.1:' + await bind(temporary, '127.0.0.1:0');
    temporary.forceShutdown();
    const client = new Downstream({ grpc: { protoDir, payment: address, product: address } } as AppConfig, new MetricsService());
    try {
      mode = 'decline';
      const response = expect(client.charge(request, 'restart')).rejects.toMatchObject({ code: status.FAILED_PRECONDITION });
      await new Promise((resolve) => setTimeout(resolve, 1200));
      await bind(server, address);
      await response;
      expect(hits).toEqual(['o:1:restart']);
    } finally {
      client.onModuleDestroy();
    }
  });

  it('cancels a hanging call at each two-second deadline', async () => {
    mode = 'hang';
    await expect(rpc.charge(request, 'r')).rejects.toMatchObject({ code: status.DEADLINE_EXCEEDED });
    expect(hits).toHaveLength(3);
  });
});
