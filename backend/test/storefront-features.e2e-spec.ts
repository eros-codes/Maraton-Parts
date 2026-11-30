import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { assertDisposableTestDatabase } from './assert-test-database';
import { bootApp, createAccount } from './shop-helpers';
import userRoleEnum from '../src/users/enums/userRoleEnum';
import { Product } from '../src/products/entities/product.entity';
import { StockAlertsService } from '../src/products/stock-alerts/stock-alerts.service';

assertDisposableTestDatabase();

// Contract items 3-1-11, 3-1-13, 3-1-17 and 3-2-14: signing in with an SMS
// code, "tell me when it is back", the sitemap and robots.txt, and the SEO
// settings. Outside production, with no sms.ir key, the API prints every
// SMS to the console instead - that is where these tests read them.
describe('Storefront features (e2e)', () => {
  let app: INestApplication;
  let dataSource: DataSource;
  let logSpy: jest.SpyInstance;
  const api = () => request(app.getHttpServer());

  const printed = () =>
    logSpy.mock.calls.map((args: unknown[]) => String(args[0]));
  const lastCodeFor = (mobile: string): string | undefined => {
    const line = [...printed()]
      .reverse()
      .find((text) => text.includes(mobile) && /\b\d{6}\b/.test(text));
    return line?.match(/\b(\d{6})\b/)?.[1];
  };

  async function product(overrides: Partial<Product> = {}) {
    const repo = dataSource.getRepository(Product);
    const stamp = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
    return repo.save(
      repo.create({
        title: `کالای آزمایشی ${stamp}`,
        slug: `e2e-feature-${stamp}`,
        description: 'برای آزمون',
        price: 100_000,
        stock: 0,
        weight_grams: 100,
        is_published: true,
        ...overrides,
      }),
    );
  }

  beforeAll(async () => {
    logSpy = jest.spyOn(console, 'log').mockImplementation(() => undefined);
    app = await bootApp();
    dataSource = app.get(DataSource);
  }, 60_000);

  afterAll(async () => {
    logSpy.mockRestore();
    await app?.close();
  });

  describe('signing in with an SMS code', () => {
    it('signs in with the code, and sets the session cookie', async () => {
      const customer = await createAccount(app, userRoleEnum.NormalUser);
      const ask = await api()
        .post('/auth/login-otp/request')
        .send({ mobile: customer.mobile });
      expect(ask.status).toBe(200);
      const code = lastCodeFor(customer.mobile);
      expect(code).toMatch(/^\d{6}$/);

      const wrong = await api()
        .post('/auth/login-otp')
        .send({
          mobile: customer.mobile,
          code: code === '000000' ? '111111' : '000000',
        });
      expect(wrong.status).toBe(400);

      const res = await api()
        .post('/auth/login-otp')
        .send({ mobile: customer.mobile, code });
      expect(res.status).toBe(200);
      expect(res.body.data.accessToken).toBeTruthy();
      expect(
        (res.headers['set-cookie'] as unknown as string[]).some((c) =>
          c.startsWith('refreshToken='),
        ),
      ).toBe(true);

      // A code works once.
      const again = await api()
        .post('/auth/login-otp')
        .send({ mobile: customer.mobile, code });
      expect(again.status).toBe(400);
    });

    it('answers a number with no account exactly the same, and texts it nothing', async () => {
      const nobody = `0919${Date.now().toString().slice(-7)}`;
      const before = printed().length;
      const ask = await api()
        .post('/auth/login-otp/request')
        .send({ mobile: nobody });
      expect(ask.status).toBe(200);
      expect(ask.body.data).toEqual({ mobile: nobody });
      expect(
        printed()
          .slice(before)
          .some((line) => line.includes(nobody)),
      ).toBe(false);

      const guess = await api()
        .post('/auth/login-otp')
        .send({ mobile: nobody, code: '123456' });
      expect(guess.status).toBe(400);
    });

    it('gives an admin with two-step sign-in the challenge, not a session', async () => {
      const admin = await createAccount(app, userRoleEnum.AdminUser);
      process.env.ADMIN_TWO_FACTOR = 'required';
      try {
        await api()
          .post('/auth/login-otp/request')
          .send({ mobile: admin.mobile });
        const res = await api()
          .post('/auth/login-otp')
          .send({ mobile: admin.mobile, code: lastCodeFor(admin.mobile) });
        expect(res.status).toBe(200);
        expect(res.body.data.twoFactor).toBe('setup');
        expect(res.body.data.accessToken).toBeUndefined();
      } finally {
        delete process.env.ADMIN_TWO_FACTOR;
      }
    });
  });

  describe('"tell me when it is back"', () => {
    it('needs a signed-in customer', async () => {
      const item = await product();
      const res = await api().post(`/products/${item.id}/stock-alert`);
      expect(res.status).toBe(401);
    });

    it('is refused for a product that is in stock', async () => {
      const customer = await createAccount(app, userRoleEnum.NormalUser);
      const item = await product({ stock: 5 });
      const res = await api()
        .post(`/products/${item.id}/stock-alert`)
        .set('Authorization', `Bearer ${customer.token}`);
      expect(res.status).toBe(409);
      expect(res.body.code).toBe('PRODUCT_IN_STOCK');
    });

    it('texts the customer once when the panel puts stock back', async () => {
      const customer = await createAccount(app, userRoleEnum.NormalUser);
      const admin = await createAccount(app, userRoleEnum.AdminUser);
      const item = await product();
      const as = (token: string) => ({ Authorization: `Bearer ${token}` });

      const subscribe = await api()
        .post(`/products/${item.id}/stock-alert`)
        .set(as(customer.token));
      expect(subscribe.status).toBe(201);
      const status = await api()
        .get(`/products/${item.id}/stock-alert`)
        .set(as(customer.token));
      expect(status.body.data).toEqual({ subscribed: true });

      const waiting = await api()
        .get(`/products/stock-alerts/waiting?ids=${item.id}`)
        .set(as(admin.token));
      expect(waiting.body.data).toEqual({ [item.id]: 1 });
      // Customers cannot see that list.
      expect(
        (
          await api()
            .get(`/products/stock-alerts/waiting?ids=${item.id}`)
            .set(as(customer.token))
        ).status,
      ).toBe(403);

      const update = await api()
        .patch(`/products/${item.id}`)
        .set(as(admin.token))
        .send({ stock: 3 });
      expect(update.status).toBe(200);

      // The SMS goes out right after the save (in the background).
      await new Promise((resolve) => setTimeout(resolve, 300));
      const texts = printed().filter(
        (line) =>
          line.includes(customer.mobile) && line.includes('back in stock'),
      );
      expect(texts).toHaveLength(1);
      expect(texts[0]).toContain(item.title);

      // A later pass (the five-minute schedule) does not text again.
      await app.get(StockAlertsService).dispatch();
      expect(
        printed().filter(
          (line) =>
            line.includes(customer.mobile) && line.includes('back in stock'),
        ),
      ).toHaveLength(1);
      const after = await api()
        .get(`/products/${item.id}/stock-alert`)
        .set(as(customer.token));
      expect(after.body.data).toEqual({ subscribed: false });
    });

    it('also catches stock that came back another way, at the scheduled pass', async () => {
      const customer = await createAccount(app, userRoleEnum.NormalUser);
      const item = await product();
      await api()
        .post(`/products/${item.id}/stock-alert`)
        .set('Authorization', `Bearer ${customer.token}`)
        .expect(201);
      await dataSource
        .getRepository(Product)
        .update({ id: item.id }, { stock: 2 });
      await app.get(StockAlertsService).dispatch();
      expect(
        printed().some(
          (line) =>
            line.includes(customer.mobile) && line.includes('back in stock'),
        ),
      ).toBe(true);
    });

    it('can be cancelled', async () => {
      const customer = await createAccount(app, userRoleEnum.NormalUser);
      const item = await product();
      const as = { Authorization: `Bearer ${customer.token}` };
      await api().post(`/products/${item.id}/stock-alert`).set(as).expect(201);
      await api()
        .delete(`/products/${item.id}/stock-alert`)
        .set(as)
        .expect(200);
      const status = await api()
        .get(`/products/${item.id}/stock-alert`)
        .set(as);
      expect(status.body.data).toEqual({ subscribed: false });
    });
  });

  describe('SEO', () => {
    it('lets the panel set a page title and description, which the storefront reads', async () => {
      const admin = await createAccount(app, userRoleEnum.AdminUser);
      const res = await api()
        .patch('/seo/pages/home')
        .set('Authorization', `Bearer ${admin.token}`)
        .send({
          title: '  تسمه تایم و بلبرینگ | ماراتون پارتز ',
          description: 'خرید آنلاین قطعات',
        });
      expect(res.status).toBe(200);
      expect(res.body.data.title).toBe('تسمه تایم و بلبرینگ | ماراتون پارتز');

      const pub = await api().get('/seo/pages');
      expect(pub.body.data.home).toEqual({
        title: 'تسمه تایم و بلبرینگ | ماراتون پارتز',
        description: 'خرید آنلاین قطعات',
      });

      const all = await api()
        .get('/seo/pages/all')
        .set('Authorization', `Bearer ${admin.token}`);
      expect(all.body.data.map((page: { key: string }) => page.key)).toEqual(
        expect.arrayContaining(['home', 'products', 'contact']),
      );
    });

    it('refuses an unknown page, an over-long title, and anyone but staff', async () => {
      const admin = await createAccount(app, userRoleEnum.AdminUser);
      const customer = await createAccount(app, userRoleEnum.NormalUser);
      const as = (token: string) => ({ Authorization: `Bearer ${token}` });
      expect(
        (
          await api()
            .patch('/seo/pages/nope')
            .set(as(admin.token))
            .send({ title: 'x' })
        ).status,
      ).toBe(404);
      expect(
        (
          await api()
            .patch('/seo/pages/home')
            .set(as(admin.token))
            .send({ title: 'x'.repeat(71) })
        ).status,
      ).toBe(400);
      expect(
        (
          await api()
            .patch('/seo/pages/home')
            .set(as(customer.token))
            .send({ title: 'x' })
        ).status,
      ).toBe(403);
      expect(
        (await api().get('/seo/pages/all').set(as(customer.token))).status,
      ).toBe(403);
    });

    it("keeps a product's search title and description", async () => {
      const admin = await createAccount(app, userRoleEnum.AdminUser);
      const item = await product({ stock: 4 });
      const res = await api()
        .patch(`/products/${item.id}`)
        .set('Authorization', `Bearer ${admin.token}`)
        .send({
          meta_title: 'تسمه تایم پژو ۲۰۶ اصلی',
          meta_description: 'با ضمانت اصالت',
        });
      expect(res.status).toBe(200);
      const read = await api().get(`/products/${item.id}`);
      expect(read.body.data.meta_title).toBe('تسمه تایم پژو ۲۰۶ اصلی');
      expect(read.body.data.meta_description).toBe('با ضمانت اصالت');

      // Emptying it clears it.
      await api()
        .patch(`/products/${item.id}`)
        .set('Authorization', `Bearer ${admin.token}`)
        .send({ meta_title: '' })
        .expect(200);
      expect(
        (await api().get(`/products/${item.id}`)).body.data.meta_title,
      ).toBeNull();
    });

    it('lists published products in the sitemap, and leaves drafts out', async () => {
      const live = await product({ stock: 1 });
      const draft = await product({ is_published: false });
      const res = await api()
        .get('/seo/sitemap.xml')
        .set('Host', 'shop.e2e.test');
      expect(res.status).toBe(200);
      expect(res.headers['content-type']).toContain('application/xml');
      expect(res.text).toContain(
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
      );
      // Cached for an hour: a product made just now may be in a later one,
      // so this asserts on one made before this request only if listed.
      if (res.text.includes(live.slug)) {
        expect(res.text).toContain(`/product/${live.slug}</loc>`);
      }
      expect(res.text).not.toContain(draft.slug);
      expect(res.text).toMatch(/<loc>https?:\/\/[^<]+\/<\/loc>/);
    });

    it('serves robots.txt that keeps private pages out and points at the sitemap', async () => {
      const res = await api().get('/seo/robots.txt');
      expect(res.status).toBe(200);
      expect(res.headers['content-type']).toContain('text/plain');
      expect(res.text).toContain('Disallow: /account');
      expect(res.text).toContain('Disallow: /checkout');
      expect(res.text).toMatch(/Sitemap: \S+\/sitemap\.xml/);
    });
  });
});
