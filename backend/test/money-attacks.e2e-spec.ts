import { INestApplication } from '@nestjs/common';
import { createServer, Server } from 'http';
import type { AddressInfo } from 'net';
import { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { assertDisposableTestDatabase } from './assert-test-database';
import { bootApp, createAccount, idempotencyKey } from './shop-helpers';
import userRoleEnum from '../src/users/enums/userRoleEnum';

assertDisposableTestDatabase();

// Ways to pay less, to be paid for nothing, or to stop others from buying.
// Zarinpal is played by a small server here, so what the shop does with a
// payment is tested without one.
describe('Attacks on money and stock (e2e)', () => {
  let app: INestApplication;
  let dataSource: DataSource;
  let gateway: Server;
  let admin: { id: number; token: string };
  let courier: number;
  let sessions = 0;
  // What the gateway was asked to open, and what it says was paid.
  const opened = new Map<string, number>();
  const paid = new Set<string>();
  const run = Date.now();

  const api = () => request(app.getHttpServer());
  const as = (req: request.Test, token: string) =>
    req.set('Authorization', `Bearer ${token}`);
  const one = async (sql: string, parameters: unknown[] = []) => {
    const rows: Array<Record<string, any>> = await dataSource.query(
      sql,
      parameters,
    );
    return rows[0];
  };
  const shopper = (walletAmount = 0) =>
    createAccount(app, userRoleEnum.NormalUser, {
      walletAmount,
      withAddress: true,
    });
  type Shopper = Awaited<ReturnType<typeof shopper>>;

  let productCount = 0;
  async function product(price = 100_000, stock = 1000): Promise<number> {
    productCount += 1;
    const res = await as(api().post('/products'), admin.token).send({
      title: `attack ${run} ${productCount}`,
      description: 'x',
      price,
      stock,
    });
    return res.body.data.id as number;
  }
  const stockOf = async (id: number) =>
    Number((await one('SELECT stock FROM products WHERE id = ?', [id])).stock);
  const walletOf = async (id: number) =>
    Number(
      (await one('SELECT amount FROM wallets WHERE user_id = ?', [id]))
        ?.amount ?? 0,
    );

  const order = (who: Shopper, body: Record<string, unknown>) =>
    as(api().post('/orders'), who.token)
      .set('Idempotency-Key', idempotencyKey('attack'))
      .set('X-Forwarded-For', `10.0.${who.id >> 8}.${who.id & 255}`)
      .send({ addressId: who.addressId, shippingMethodId: courier, ...body });
  const setStatus = (id: number, status: string) =>
    as(api().patch(`/orders/${id}/status`), admin.token).send({ status });
  const callback = (authority: string, status = 'OK') =>
    api().get('/payments/zarinpal/callback/order').query({
      Authority: authority,
      Status: status,
    });

  beforeAll(async () => {
    gateway = createServer((req, res) => {
      let raw = '';
      req.on('data', (chunk) => (raw += chunk));
      req.on('end', () => {
        const body = JSON.parse(raw) as { amount: number; authority: string };
        res.setHeader('Content-Type', 'application/json');
        if (req.url?.includes('request')) {
          sessions += 1;
          const authority = `A${run}${sessions}`;
          opened.set(authority, body.amount);
          res.end(JSON.stringify({ data: { code: 100, authority } }));
          return;
        }
        // As the real one: the amount has to be the one that was opened.
        const right =
          paid.has(body.authority) &&
          opened.get(body.authority) === body.amount;
        res.end(
          JSON.stringify(
            right
              ? { data: { code: 100, ref_id: 1 } }
              : { data: [], errors: { code: -50 } },
          ),
        );
      });
    });
    await new Promise<void>((done) => gateway.listen(0, '127.0.0.1', done));
    process.env.ZARINPAL_API_BASE = `http://127.0.0.1:${(gateway.address() as AddressInfo).port}`;

    app = await bootApp();
    // Everyone from an address of their own, as in life: the limit of thirty
    // orders a minute is per address, and is not what is tested here.
    (app as NestExpressApplication).set('trust proxy', true);
    await app.listen(0, '127.0.0.1');
    dataSource = app.get(DataSource);
    admin = await createAccount(app, userRoleEnum.AdminUser);

    const zone = await as(api().post('/shipping/zones'), admin.token).send({
      title: `near ${run}`,
      provinces: ['تهران'],
    });
    const far = await as(api().post('/shipping/zones'), admin.token).send({
      title: `far ${run}`,
      provinces: ['استان دور'],
    });
    const method = await as(api().post('/shipping/methods'), admin.token).send({
      title: 'attack courier',
      code: `attack-${run}`,
      estimated_days_min: 1,
      estimated_days_max: 2,
      supports_cash_on_delivery: true,
    });
    courier = method.body.data.id;
    for (const [zoneId, base_cost] of [
      [zone.body.data.id, 10_000],
      [far.body.data.id, 900_000],
    ]) {
      await as(
        api().post(`/shipping/methods/${courier}/rates`),
        admin.token,
      ).send({ zoneId, base_cost });
    }
  }, 60_000);

  afterAll(async () => {
    // Other suites pick a method by there being only one.
    await dataSource.query(
      'UPDATE shipping_rates SET deleted_at = NOW(6) WHERE method_id = ?',
      [courier],
    );
    await dataSource.query(
      'UPDATE shipping_methods SET is_active = 0 WHERE id = ?',
      [courier],
    );
    await dataSource.query(
      'UPDATE shipping_zones SET deleted_at = NOW(6) WHERE title IN (?)',
      [[`near ${run}`, `far ${run}`]],
    );
    await app?.close();
    gateway.close();
    delete process.env.ZARINPAL_API_BASE;
  });

  it('cannot shrink an order after its discount was granted for a big one', async () => {
    const productId = await product();
    await as(api().post('/discount-codes'), admin.token).send({
      code: `BIG${run}`,
      capacity: 10,
      type: 'fixed',
      off_amount: 90_000,
      min_order_amount: 1_000_000,
    });
    const who = await shopper();
    const placed = await order(who, {
      items: [{ productId, quantity: 10 }],
      discountCode: `BIG${run}`,
      payOnDelivery: true,
    });
    expect(placed.status).toBe(201);
    const { id } = placed.body.data;
    await as(api().patch(`/orders/${id}`), who.token).send({
      items: [{ productId, quantity: 1 }],
    });
    const after = await one(
      'SELECT items_total, discount_amount FROM `order` WHERE id = ?',
      [id],
    );
    // One 100,000 part for 10,000 is what this used to leave behind.
    expect(Number(after.items_total)).toBe(1_000_000);
    expect(Number(after.discount_amount)).toBe(90_000);
  });

  it('cannot pay for near and have it sent far', async () => {
    const productId = await product();
    const who = await shopper();
    const placed = await order(who, {
      items: [{ productId, quantity: 1 }],
      payOnDelivery: true,
    });
    const { id } = placed.body.data;
    expect(Number(placed.body.data.shipping_cost)).toBe(10_000);
    const far = await as(api().post('/addresses'), who.token).send({
      province: 'استان دور',
      city: 'دور',
      address: 'خیابان آزادی، پلاک ۱',
      postal_code: '1234567890',
      receiver_mobile: '09121234567',
    });
    expect(far.status).toBe(201);
    await as(api().patch(`/orders/${id}`), who.token).send({
      addressId: far.body.data.id,
    });
    const after = await one(
      'SELECT shipping_cost, shippingAddressSnapshot AS a FROM `order` WHERE id = ?',
      [id],
    );
    expect(JSON.stringify(after.a)).toContain('تهران');
  });

  it('cannot empty the shelves with orders nobody pays for', async () => {
    const productId = await product(1000, 1000);
    const who = await shopper();
    const answers: Array<{ status: number; body: any }> = [];
    // At once, and then one after the other.
    answers.push(
      ...(await Promise.all(
        Array.from({ length: 8 }, () =>
          order(who, {
            items: [{ productId, quantity: 50 }],
            payOnDelivery: true,
          }),
        ),
      )),
    );
    for (let i = 0; i < 4; i += 1) {
      answers.push(
        await order(who, {
          items: [{ productId, quantity: 50 }],
          payOnDelivery: true,
        }),
      );
    }
    expect(answers.filter(({ status }) => status === 201)).toHaveLength(3);
    expect(await stockOf(productId)).toBe(850);
    expect(answers[answers.length - 1].body.code).toBe('TOO_MANY_OPEN_ORDERS');

    // Once the shop has taken one on, there is room for the next.
    const first = answers.find(({ status }) => status === 201)!.body.data.id;
    expect((await setStatus(first, 'processing')).status).toBe(200);
    const next = await order(who, {
      items: [{ productId, quantity: 1 }],
      payOnDelivery: true,
    });
    expect(next.status).toBe(201);
  }, 30_000);

  it('opens three payments per customer, also when asked for eight at once', async () => {
    const productId = await product();
    const who = await shopper();
    const answers = await Promise.all(
      Array.from({ length: 8 }, () =>
        order(who, {
          items: [{ productId, quantity: 1 }],
          payWithZarinpal: true,
        }),
      ),
    );
    expect(answers.filter(({ status }) => status === 201)).toHaveLength(3);
    expect(await stockOf(productId)).toBe(997);
  }, 30_000);

  it('keeps selling when more customers check out at once than it has connections', async () => {
    const productId = await product();
    const people: Shopper[] = [];
    while (people.length < 25) people.push(await shopper(10_000_000));
    const started = Date.now();
    const answers = await Promise.all(
      people.map((who) =>
        order(who, {
          items: [{ productId, quantity: 1 }],
          payWithWallet: true,
        }),
      ),
    );
    expect(answers.map(({ status }) => status)).toEqual(
      Array.from({ length: 25 }, () => 201),
    );
    expect(await stockOf(productId)).toBe(975);
    expect(Date.now() - started).toBeLessThan(15_000);
  }, 90_000);

  it('believes the gateway, not the address bar', async () => {
    const productId = await product();
    const who = await shopper();
    const placed = await order(who, {
      items: [{ productId, quantity: 1 }],
      payWithZarinpal: true,
    });
    const id = placed.body.data.order?.id ?? placed.body.data.id;
    const { zarinpalAuthority: authority } = await one(
      'SELECT zarinpalAuthority FROM `order` WHERE id = ?',
      [id],
    );
    // "Status=OK" typed by hand, nothing paid.
    await callback(authority);
    const status = async () =>
      (await one('SELECT status FROM `order` WHERE id = ?', [id]))
        .status as string;
    expect(await status()).toBe('cancelled');
    expect(await stockOf(productId)).toBe(1000);

    // Paid after all: to the wallet, once, however often it is replayed.
    paid.add(authority);
    await Promise.all([1, 2, 3, 4].map(() => callback(authority)));
    expect(await walletOf(who.id)).toBe(opened.get(authority));
    expect(await status()).toBe('cancelled');
  });

  it('spends a wallet once, however many orders ask for it', async () => {
    const productId = await product();
    const who = await shopper(150_000);
    const answers = await Promise.all(
      Array.from({ length: 5 }, () =>
        order(who, {
          items: [{ productId, quantity: 1 }],
          payWithWallet: true,
        }),
      ),
    );
    expect(answers.filter(({ status }) => status === 201)).toHaveLength(1);
    expect(await walletOf(who.id)).toBeGreaterThanOrEqual(0);
    expect(await stockOf(productId)).toBe(999);
  });

  it('a stolen admin session cannot turn an unpaid order into wallet money', async () => {
    const productId = await product();
    const who = await shopper();
    const placed = await order(who, {
      items: [{ productId, quantity: 1 }],
      payOnDelivery: true,
    });
    const { id } = placed.body.data;
    const marked = await setStatus(id, 'paid');
    await setStatus(id, 'cancelled');
    expect(await walletOf(who.id)).toBe(0);
    expect(marked.body.code).toBe('CONFIRMATION_REQUIRED');

    // Nor by delivering, returning and refunding one.
    const second = await order(who, {
      items: [{ productId, quantity: 1 }],
      payOnDelivery: true,
    });
    for (const status of ['processing', 'sent', 'delivered']) {
      await setStatus(second.body.data.id, status);
    }
    const item = await one('SELECT id FROM order_items WHERE order_id = ?', [
      second.body.data.id,
    ]);
    const back = await as(api().post('/returns'), who.token).send({
      orderId: second.body.data.id,
      items: [{ orderItemId: item.id, quantity: 1 }],
      reason: 'damaged',
    });
    expect(back.status).toBe(201);
    let last: request.Response | undefined;
    for (const status of ['approved', 'received', 'refunded']) {
      last = await as(
        api().patch(`/returns/${back.body.data.id}/status`),
        admin.token,
      ).send({ status });
    }
    expect(last?.body.code).toBe('CONFIRMATION_REQUIRED');
    expect(await walletOf(who.id)).toBe(0);
  });
});
