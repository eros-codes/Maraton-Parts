import request from 'supertest';
import type { App } from 'supertest/types';
import { INestApplication } from '@nestjs/common';
import { CACHE_MANAGER } from '@nestjs/cache-manager';
import { DataSource } from 'typeorm';
import sharp from 'sharp';
import { bootApp, confirmationFor, createAccount } from './shop-helpers';
import { httpLogSerializers } from '../src/common/logging/http-log';
import userRoleEnum from '../src/users/enums/userRoleEnum';

// What someone can do by sending the API things it did not ask for, and
// what it gives away about people and unreleased products. Every case here
// worked, or crashed the request, before it was closed.
jest.setTimeout(120_000);

type Account = Awaited<ReturnType<typeof createAccount>>;
type Body = { data: any; code?: string; message?: unknown };

describe('Hostile input and leaking data (e2e)', () => {
  let app: INestApplication;
  let http: App;
  let admin: Account;
  let victim: Account;
  let attacker: Account;
  let draft: { id: number; title: string };
  let live: { id: number; title: string };

  const as = (who: Account) => ({ Authorization: `Bearer ${who.token}` });
  const product = async (is_published: boolean) => {
    const title = `${is_published ? 'live' : 'secret-draft'}-${Date.now()}`;
    const res = await request(http)
      .post('/products')
      .set(as(admin))
      .send({ title, description: 'd', price: 1000, stock: 5, is_published })
      .expect(201);
    return { id: (res.body as Body).data.id as number, title };
  };

  beforeAll(async () => {
    app = await bootApp();
    // Listening for real: requests sent together share this one server.
    await app.listen(0, '127.0.0.1');
    http = app.getHttpServer() as App;
    admin = await createAccount(app, userRoleEnum.AdminUser);
    victim = await createAccount(app, userRoleEnum.NormalUser, {
      withAddress: true,
      walletAmount: 5000,
    });
    attacker = await createAccount(app, userRoleEnum.NormalUser);
    draft = await product(false);
    live = await product(true);
  });

  afterAll(async () => {
    await app.close();
  });

  describe('a product that is not published yet', () => {
    it.each([
      ['a review', 'post', '/comments', { comment: 'hello there', rate: 5 }],
      ['a favourite', 'post', '/products/bookmark', {}],
      ['the basket', 'post', '/products/basket', { quantity: 1 }],
    ])(
      'does not give its title away through %s',
      async (_n, _m, path, extra) => {
        const id = path === '/comments' ? 'productId' : 'product_id';
        for (const key of [
          id,
          id === 'productId' ? 'product_id' : 'productId',
        ]) {
          const res = await request(http)
            .post(path)
            .set(as(attacker))
            .send({ ...extra, [key]: draft.id });
          expect(res.status).toBeGreaterThanOrEqual(400);
          expect(JSON.stringify(res.body)).not.toContain('secret-draft');
        }
      },
    );

    it('takes its reviews down with it', async () => {
      const pulled = await product(true);
      const made = await request(http)
        .post('/comments')
        .set(as(attacker))
        .send({ productId: pulled.id, comment: 'nice one', rate: 4 })
        .expect(201);
      const commentId = (made.body as Body).data.id as number;
      await request(http)
        .patch(`/comments/${commentId}/status`)
        .set(as(admin))
        .send({ status: 'approved' })
        .expect(200);
      await request(http)
        .patch(`/products/${pulled.id}`)
        .set(as(admin))
        .send({ is_published: false })
        .expect(200);
      const list = await request(http).get(`/comments?productId=${pulled.id}`);
      expect((list.body as Body).data).toEqual([]);
      await request(http).get(`/comments/${commentId}`).expect(404);
      await request(http).get(`/products/${pulled.id}/related`).expect(404);
      // The panel still moderates them.
      await request(http)
        .get(`/comments/${commentId}`)
        .set(as(admin))
        .expect(200);
    });

    it('does not show partners its wholesale price', async () => {
      await app
        .get(DataSource)
        .query("UPDATE users SET partner_status = 'approved' WHERE id = ?", [
          attacker.id,
        ]);
      const res = await request(http)
        .get(`/products/wholesale-prices?ids=${draft.id},${live.id}`)
        .set(as(attacker))
        .expect(200);
      expect(
        (res.body as Body).data.map(
          (row: { productId: number }) => row.productId,
        ),
      ).toEqual([live.id]);
    });
  });

  it('never shows a phone number typed as a name next to a review', async () => {
    const shy = await createAccount(app, userRoleEnum.NormalUser);
    await request(http)
      .patch(`/users/${shy.id}`)
      .set(as(shy))
      .send({ display_name: '۰۹۱۲ ۳۴۵ ۶۷۸۹' })
      .expect(200);
    const made = await request(http)
      .post('/comments')
      .set(as(shy))
      .send({ productId: live.id, comment: 'good part', rate: 5 })
      .expect(201);
    const id = (made.body as Body).data.id as number;
    await request(http)
      .patch(`/comments/${id}/status`)
      .set(as(admin))
      .send({ status: 'approved' })
      .expect(200);
    const seen = await request(http).get(`/comments/${id}`).expect(200);
    expect((seen.body as Body).data.user.display_name).toBeNull();
    const staff = await request(http).get(`/comments/${id}`).set(as(admin));
    expect((staff.body as Body).data.user.display_name).toContain('۰۹۱۲');
  });

  it('answers 400, never 500, to values that make no sense', async () => {
    const confirmation = await confirmationFor(app, admin.token);
    const cases: Array<[Account, 'post' | 'patch', string, unknown]> = [
      [victim, 'patch', `/addresses/${victim.addressId}`, { province: null }],
      [victim, 'patch', `/addresses/${victim.addressId}`, [{ city: 'x' }]],
      [victim, 'patch', `/users/${victim.id}`, []],
      [
        victim,
        'post',
        '/tickets',
        {
          title: 't',
          subject: 's',
          description: 'd',
          reply_to: { toString: 1 },
        },
      ],
      [admin, 'patch', `/products/${live.id}`, { title: null }],
      [admin, 'patch', `/products/${live.id}`, { weight_grams: null }],
      [
        admin,
        'post',
        '/products',
        {
          title: 'x',
          description: 'd',
          price: 1,
          stock: 1,
          weight_grams: null,
        },
      ],
      [admin, 'post', '/users', [{ role: 'admin' }]],
      [admin, 'post', '/categories', { title: null }],
    ];
    const answers: string[] = [];
    for (const [who, method, path, body] of cases) {
      const res = await request(http)
        [method](path)
        .set(as(who))
        .set(confirmation)
        .send(body as object);
      if (res.status !== 400)
        answers.push(
          `${method} ${path} ${JSON.stringify(body)}: ${res.status}`,
        );
    }
    expect(answers).toEqual([]);

    // An optional field sent as null is one that was not sent.
    await request(http)
      .patch(`/products/${live.id}`)
      .set(as(admin))
      .send({ slug: null })
      .expect(200);
    for (const [path, create, patch] of [
      ['/categories', { title: `c-${Date.now()}` }, { slug: null }],
      ['/brands', { title: `b-${Date.now()}` }, { slug: null }],
      [
        '/articles',
        { title: 'a', kind: 'link', url: 'https://a.ir' },
        { categoryIds: null, productIds: null },
      ],
    ] as const) {
      const made = await request(http)
        .post(path)
        .set(as(admin))
        .send(create)
        .expect(201);
      await request(http)
        .patch(`${path}/${(made.body as Body).data.id}`)
        .set(as(admin))
        .send(patch)
        .expect(200);
    }
  });

  it("keeps one customer's data from another", async () => {
    const order = await request(http)
      .post('/tickets')
      .set(as(victim))
      .send({ title: 'private', subject: 's', description: 'private words' })
      .expect(201);
    const ticketId = (order.body as Body).data.id as number;
    const refused: string[] = [];
    for (const [method, path] of [
      ['get', `/users/${victim.id}`],
      ['patch', `/users/${victim.id}`],
      ['delete', `/users/${victim.id}`],
      ['get', `/addresses/${victim.addressId}`],
      ['patch', `/addresses/${victim.addressId}`],
      ['delete', `/addresses/${victim.addressId}`],
      ['get', `/tickets/${ticketId}`],
      ['get', `/tickets/${ticketId}/replies`],
      ['get', `/products/basket/${victim.id}`],
      ['get', '/users'],
      ['get', '/audit-logs'],
      ['get', '/wallets'],
      ['get', '/reports/sales'],
      ['get', '/products/stock-alerts/waiting?ids=1'],
    ] as const) {
      const res = await request(http)
        [method](path)
        .set(as(attacker))
        .send(method === 'get' ? undefined : {});
      if (res.status !== 403 && res.status !== 404)
        refused.push(`${method} ${path}: ${res.status}`);
      expect(JSON.stringify(res.body)).not.toContain(victim.mobile);
      expect(JSON.stringify(res.body)).not.toContain('private words');
    }
    expect(refused).toEqual([]);
  });

  it('never answers with a password hash or token bookkeeping', async () => {
    for (const path of [
      '/users',
      `/users/${victim.id}`,
      '/addresses',
      '/tickets',
      '/orders',
      '/comments',
      '/returns',
      '/wallets',
    ]) {
      const res = await request(http).get(path).set(as(admin));
      expect(JSON.stringify(res.body)).not.toMatch(
        /\$2[aby]\$|tokens_valid_after|"password"|two_factor|totp/i,
      );
    }
  });

  it('forgets who a deleted customer was', async () => {
    const leaver = await createAccount(app, userRoleEnum.NormalUser, {
      withAddress: true,
    });
    await request(http)
      .post('/users/me/partner-request')
      .set(as(leaver))
      .send({ businessName: 'My garage', note: 'call me' })
      .expect(201);
    await request(http)
      .delete(`/users/${leaver.id}`)
      .set(as(leaver))
      .expect(200);
    const db = app.get(DataSource);
    const [row] = await db.query('SELECT * FROM users WHERE id = ?', [
      leaver.id,
    ]);
    expect(JSON.stringify(row)).not.toMatch(/garage|call me/);
    const [left] = await db.query(
      'SELECT COUNT(*) AS n FROM addresses WHERE receiver_mobile = ?',
      [leaver.mobile],
    );
    expect(Number(left.n)).toBe(0);
  });

  it('does not let one account store addresses without end', async () => {
    const hoarder = await createAccount(app, userRoleEnum.NormalUser);
    const answers = await Promise.all(
      Array.from({ length: 30 }, () =>
        request(http).post('/addresses').set(as(hoarder)).send({
          province: 'تهران',
          city: 'تهران',
          address: 'خیابان ۱',
          postal_code: '1234567890',
          receiver_mobile: '09120000000',
        }),
      ),
    );
    expect(answers.filter((res) => res.status === 201)).toHaveLength(20);
    expect(
      answers.filter(
        (res) => (res.body as Body).code === 'ADDRESS_LIMIT_REACHED',
      ),
    ).toHaveLength(10);
  });

  it('does not keep every search ever made in memory', async () => {
    const cache = app.get<{
      set(key: string, value: unknown, ttl?: number): Promise<unknown>;
      get(key: string): Promise<unknown>;
    }>(CACHE_MANAGER);
    for (let i = 0; i < 5000; i += 1)
      await cache.set(`flood-${i}`, 'x'.repeat(1000));
    let held = 0;
    for (let i = 0; i < 5000; i += 1)
      if (await cache.get(`flood-${i}`)) held += 1;
    expect(held).toBeLessThanOrEqual(500);
    // The catalogue still answers, and still notices changes.
    await request(http).get('/products').expect(200);
    await request(http)
      .patch(`/products/${live.id}`)
      .set(as(admin))
      .send({ price: 4321 })
      .expect(200);
    const fresh = await request(http).get(`/products/${live.id}`);
    expect((fresh.body as Body).data.price).toBe(4321);
  });

  describe('uploads', () => {
    const upload = (path: string, field: string, file: Buffer, name: string) =>
      request(http).post(path).set(as(admin)).attach(field, file, name);

    it('refuses anything that is not what it claims to be', async () => {
      const svg = Buffer.from(
        '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>',
      );
      const html = Buffer.from('<html><script>alert(1)</script></html>');
      const jpegHead = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), html]);
      const pngBomb = await sharp({
        create: {
          width: 12000,
          height: 12000,
          channels: 3,
          background: '#fff',
        },
      })
        .png()
        .toBuffer();
      const images = `/products/${live.id}/images`;
      for (const [file, name] of [
        [svg, 'a.svg'],
        [svg, 'a.png'],
        [html, 'a.jpg'],
        [jpegHead, 'a.jpg'],
        [pngBomb, 'a.png'],
        [Buffer.alloc(0), 'a.png'],
      ] as Array<[Buffer, string]>) {
        const res = await upload(images, 'images', file, name);
        expect([name, res.status]).toEqual([name, 400]);
      }
      const video = `/products/${live.id}/video`;
      const boxes = Buffer.alloc(64);
      boxes.writeUInt32BE(16, 0);
      boxes.write('ftyp', 4);
      boxes.writeUInt32BE(48, 16);
      boxes.write('moov', 20);
      boxes.writeUInt32BE(8, 24);
      boxes.write('mvhd', 28);
      for (const file of [html, boxes]) {
        const res = await upload(video, 'video', file, 'a.mp4');
        expect(res.status).toBe(400);
      }
      await request(http)
        .post(images)
        .set(as(admin))
        .set('Content-Type', 'multipart/form-data; boundary=x')
        .send(
          '--x\r\nContent-Disposition: form-data; name="images"; filename="a"\r\n\r\nabc',
        )
        .expect(400);
    });

    it('names stored files itself, whatever the upload is called', async () => {
      const photo = await sharp({
        create: { width: 50, height: 50, channels: 3, background: '#f00' },
      })
        .withExif({ IFD0: { Copyright: 'GPS-SECRET' } })
        .jpeg()
        .toBuffer();
      const res = await upload(
        `/products/${live.id}/images`,
        'images',
        photo,
        '../../../evil.php',
      );
      expect(res.status).toBe(201);
      const url = (res.body as Body).data.images[0].url as string;
      expect(url).toMatch(/\/uploads\/products\/[0-9a-f-]{36}\.webp$/);
    });

    it('takes no file from anyone but an admin', async () => {
      for (const path of [
        `/products/${live.id}/images`,
        `/products/${live.id}/video`,
      ]) {
        await request(http)
          .post(path)
          .attach('images', Buffer.from('x'), 'a')
          .expect(401);
        await request(http).post(path).set(as(attacker)).expect(403);
      }
    });
  });

  it('writes no secrets or customer details into the request log', () => {
    const line = JSON.stringify(
      httpLogSerializers.req({
        id: 1,
        method: 'GET',
        url: '/users?search=09121234567&page=2&Authority=A000123',
        headers: {
          host: 'shop.ir',
          'user-agent': 'Firefox',
          authorization: 'Bearer aaa',
          cookie: 'refresh=bbb',
          'x-confirmation': 'ccc',
          'idempotency-key': 'ddd',
          referer: 'https://shop.ir/x?token=eee',
        },
        query: { search: '09121234567' },
        remoteAddress: '1.2.3.4',
      }),
    );
    expect(line).not.toMatch(/0912|A000123|aaa|bbb|ccc|ddd|eee/);
    expect(line).toContain('/users?');
    expect(line).toContain('Firefox');
    expect(line).toContain('1.2.3.4');
  });
});
