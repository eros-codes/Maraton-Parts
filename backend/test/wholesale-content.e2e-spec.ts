import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { assertDisposableTestDatabase } from './assert-test-database';
import { bootApp, createAccount, idempotencyKey } from './shop-helpers';
import userRoleEnum from '../src/users/enums/userRoleEnum';

assertDisposableTestDatabase();

// Contract items 3-1-9/3-2-7 (banners), 3-1-10/3-2-8 (articles) and
// 3-1-16/3-2-13 (wholesale prices and partners).
describe('Wholesale, banners and articles (e2e)', () => {
  let app: INestApplication;
  let dataSource: DataSource;
  let admin: { token: string };
  let shippingMethodId: number;
  const run = Date.now();
  const api = () => request(app.getHttpServer());
  const asAdmin = (req: request.Test) =>
    req.set('Authorization', `Bearer ${admin.token}`);

  beforeAll(async () => {
    app = await bootApp();
    dataSource = app.get(DataSource);
    admin = await createAccount(app, userRoleEnum.AdminUser);

    const zone = await asAdmin(api().post('/shipping/zones')).send({
      title: `e2e-wh-zone-${run}`,
      provinces: [],
      is_default: true,
    });
    const method = await asAdmin(api().post('/shipping/methods')).send({
      title: 'e2e wholesale post',
      code: `e2e-wh-${run}`,
      estimated_days_min: 1,
      estimated_days_max: 2,
    });
    shippingMethodId = method.body.data.id;
    await asAdmin(
      api().post(`/shipping/methods/${shippingMethodId}/rates`),
    ).send({
      zoneId: zone.body.data.id,
      base_cost: 0,
      per_kg_cost: 0,
    });
  }, 60_000);

  afterAll(async () => {
    await app?.close();
  });

  describe('wholesale', () => {
    let productId: number;

    beforeAll(async () => {
      const res = await asAdmin(api().post('/products')).send({
        title: `E2E belt wholesale ${run}`,
        description: 'برای آزمون عمده',
        price: 1_000_000,
        stock: 50,
        weight_grams: 100,
        wholesale_price: 800_000,
        wholesale_min_qty: 5,
      });
      expect(res.status).toBe(201);
      productId = res.body.data.id;
    });

    it('keeps wholesale terms out of the public catalogue', async () => {
      const res = await api().get(`/products/${productId}`);
      expect(res.status).toBe(200);
      expect(res.body.data.price).toBe(1_000_000);
      expect(res.body.data).not.toHaveProperty('wholesale_price');
      expect(res.body.data).not.toHaveProperty('wholesale_min_qty');
    });

    it('refuses a wholesale price above the normal price', async () => {
      const res = await asAdmin(api().patch(`/products/${productId}`)).send({
        wholesale_price: 1_200_000,
      });
      expect(res.status).toBe(400);
    });

    it('shows wholesale terms to the panel and to approved partners only', async () => {
      const panel = await asAdmin(
        api().get(`/products/wholesale-prices?ids=${productId}`),
      );
      expect(panel.status).toBe(200);
      expect(panel.body.data).toEqual([
        { productId, price: 800_000, minQty: 5 },
      ]);

      const customer = await createAccount(app, userRoleEnum.NormalUser);
      const refused = await api()
        .get(`/products/wholesale-prices?ids=${productId}`)
        .set('Authorization', `Bearer ${customer.token}`);
      expect(refused.status).toBe(403);
      expect(refused.body.code).toBe('NOT_A_PARTNER');
    });

    it('runs a partner request from asking to approval', async () => {
      const customer = await createAccount(app, userRoleEnum.NormalUser);
      const auth = { Authorization: `Bearer ${customer.token}` };

      const asked = await api()
        .post('/users/me/partner-request')
        .set(auth)
        .send({ businessName: 'تعمیرگاه آزمایشی', note: 'خرید کارتنی' });
      expect(asked.status).toBe(201);
      expect(asked.body.data.partner_status).toBe('pending');

      const twice = await api()
        .post('/users/me/partner-request')
        .set(auth)
        .send({ businessName: 'تعمیرگاه آزمایشی' });
      expect(twice.status).toBe(409);
      expect(twice.body.code).toBe('PARTNER_REQUEST_PENDING');

      const waiting = await asAdmin(api().get('/users?partnerStatus=pending'));
      expect(
        waiting.body.data.items.some(
          (u: { id: number }) => u.id === customer.id,
        ),
      ).toBe(true);

      // Only an admin decides.
      const self = await api()
        .patch(`/users/${customer.id}/partner`)
        .set(auth)
        .send({ status: 'approved' });
      expect(self.status).toBe(403);

      const rejected = await asAdmin(
        api().patch(`/users/${customer.id}/partner`),
      ).send({ status: 'rejected', note: 'مدارک کامل نیست' });
      expect(rejected.status).toBe(200);
      expect(rejected.body.data.partner_review_note).toBe('مدارک کامل نیست');

      // A rejected customer may ask again.
      const again = await api()
        .post('/users/me/partner-request')
        .set(auth)
        .send({ businessName: 'تعمیرگاه آزمایشی' });
      expect(again.status).toBe(201);

      const approved = await asAdmin(
        api().patch(`/users/${customer.id}/partner`),
      ).send({ status: 'approved' });
      expect(approved.body.data.partner_status).toBe('approved');

      const prices = await api()
        .get(`/products/wholesale-prices?ids=${productId}`)
        .set(auth);
      expect(prices.status).toBe(200);
      expect(prices.body.data[0].price).toBe(800_000);
    });

    it('charges a partner the wholesale price from the minimum quantity on', async () => {
      const partner = await createAccount(app, userRoleEnum.NormalUser, {
        walletAmount: 50_000_000,
        withAddress: true,
      });
      await asAdmin(api().patch(`/users/${partner.id}/partner`)).send({
        status: 'approved',
      });
      const quote = (quantity: number, who = partner) =>
        api()
          .post('/orders/quote')
          .set('Authorization', `Bearer ${who.token}`)
          .send({
            addressId: who.addressId,
            shippingMethodId,
            items: [{ productId, quantity }],
          });

      const few = await quote(4);
      expect(few.status).toBe(200);
      expect(few.body.data.items_total).toBe(4_000_000);

      const enough = await quote(5);
      expect(enough.body.data.items_total).toBe(4_000_000); // 5 x 800,000

      // The same quantity, for someone who is not a partner.
      const retail = await createAccount(app, userRoleEnum.NormalUser, {
        withAddress: true,
      });
      const notPartner = await quote(5, retail);
      expect(notPartner.body.data.items_total).toBe(5_000_000);

      // The order is charged what the quote said.
      const order = await api()
        .post('/orders')
        .set('Authorization', `Bearer ${partner.token}`)
        .set('Idempotency-Key', idempotencyKey('wholesale'))
        .send({
          addressId: partner.addressId,
          payWithWallet: true,
          shippingMethodId,
          items: [{ productId, quantity: 5 }],
        });
      expect(order.status).toBe(201);
      const [line] = await dataSource.query(
        'SELECT price FROM order_items WHERE order_id = ? LIMIT 1',
        [order.body.data.id],
      );
      expect(Number(line.price)).toBe(800_000);
    });

    it('never charges a partner more than a running sale', async () => {
      await asAdmin(api().patch(`/products/${productId}`)).send({
        sale_price: 700_000,
      });
      const partner = await createAccount(app, userRoleEnum.NormalUser, {
        withAddress: true,
      });
      await asAdmin(api().patch(`/users/${partner.id}/partner`)).send({
        status: 'approved',
      });
      const res = await api()
        .post('/orders/quote')
        .set('Authorization', `Bearer ${partner.token}`)
        .send({
          addressId: partner.addressId,
          shippingMethodId,
          items: [{ productId, quantity: 10 }],
        });
      expect(res.body.data.items_total).toBe(7_000_000);
    });
  });

  describe('banners', () => {
    it('serves the seeded slides, and the panel edits them', async () => {
      const list = await api().get('/banners');
      expect(list.status).toBe(200);
      expect(list.body.data.length).toBeGreaterThanOrEqual(3);
      expect(list.body.data[0]).not.toHaveProperty('image_key');

      const created = await asAdmin(api().post('/banners')).send({
        title: `بنر آزمایشی ${run}`,
        subtitle: 'زیرعنوان',
        cta_label: 'ببینید',
        link: '/products?onSale=true',
        tint: 'mist',
      });
      expect(created.status).toBe(201);
      const id = created.body.data.id;

      const hidden = await asAdmin(api().patch(`/banners/${id}`)).send({
        is_active: false,
      });
      expect(hidden.status).toBe(200);
      const after = await api().get('/banners');
      expect(after.body.data.some((b: { id: number }) => b.id === id)).toBe(
        false,
      );

      const removed = await asAdmin(api().delete(`/banners/${id}`));
      expect(removed.status).toBe(200);
    });

    it('refuses a script link and a non-admin', async () => {
      const bad = await asAdmin(api().post('/banners')).send({
        title: 'بد',
        link: 'javascript:alert(1)',
      });
      expect(bad.status).toBe(400);

      const customer = await createAccount(app, userRoleEnum.NormalUser);
      const refused = await api()
        .post('/banners')
        .set('Authorization', `Bearer ${customer.token}`)
        .send({ title: 'x' });
      expect(refused.status).toBe(403);
    });

    it('takes an uploaded picture and re-encodes it', async () => {
      const created = await asAdmin(api().post('/banners')).send({
        title: `بنر تصویر ${run}`,
      });
      const id = created.body.data.id;
      // A 1x1 PNG.
      const png = Buffer.from(
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
        'base64',
      );
      const res = await asAdmin(api().post(`/banners/${id}/image`)).attach(
        'image',
        png,
        'banner.png',
      );
      expect(res.status).toBe(201);
      expect(res.body.data.image_url).toMatch(/\/uploads\/banners\/.+\.webp$/);

      const notImage = await asAdmin(api().post(`/banners/${id}/image`)).attach(
        'image',
        Buffer.from('hello'),
        'x.png',
      );
      expect(notImage.status).toBe(400);
      await asAdmin(api().delete(`/banners/${id}`));
    });
  });

  describe('articles', () => {
    it('serves the seeded PDFs', async () => {
      const res = await api().get('/articles');
      expect(res.status).toBe(200);
      expect(res.body.data.length).toBeGreaterThanOrEqual(6);
      expect(res.body.data[0]).toMatchObject({ kind: 'pdf' });
    });

    it('adds a link article, and a PDF one once its file is in', async () => {
      const link = await asAdmin(api().post('/articles')).send({
        title: `مقاله لینک ${run}`,
        kind: 'link',
        url: 'https://example.com/belts',
        show_in_footer: true,
      });
      expect(link.status).toBe(201);

      const noUrl = await asAdmin(api().post('/articles')).send({
        title: 'بی‌آدرس',
        kind: 'link',
      });
      expect(noUrl.status).toBe(400);

      const pdf = await asAdmin(api().post('/articles')).send({
        title: `مقاله پی‌دی‌اف ${run}`,
        kind: 'pdf',
      });
      expect(pdf.status).toBe(201);
      const pdfId = pdf.body.data.id;

      // No file yet: not on the storefront.
      let list = await api().get('/articles');
      expect(list.body.data.some((a: { id: number }) => a.id === pdfId)).toBe(
        false,
      );

      const notPdf = await asAdmin(
        api().post(`/articles/${pdfId}/file`),
      ).attach('file', Buffer.from('<html>no</html>'), 'fake.pdf');
      expect(notPdf.status).toBe(400);
      expect(notPdf.body.code).toBe('NOT_A_PDF');

      const uploaded = await asAdmin(
        api().post(`/articles/${pdfId}/file`),
      ).attach(
        'file',
        Buffer.from('%PDF-1.4\n%âã\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF'),
        'guide.pdf',
      );
      expect(uploaded.status).toBe(201);
      expect(uploaded.body.data.url).toMatch(/\/uploads\/articles\/.+\.pdf$/);

      list = await api().get('/articles');
      expect(list.body.data.some((a: { id: number }) => a.id === pdfId)).toBe(
        true,
      );

      // A link can only point at a real web address.
      const script = await asAdmin(
        api().patch(`/articles/${link.body.data.id}`),
      ).send({ url: 'javascript:alert(1)' });
      expect(script.status).toBe(400);

      await asAdmin(api().delete(`/articles/${pdfId}`));
      await asAdmin(api().delete(`/articles/${link.body.data.id}`));
    });
  });

  describe('articles on product pages', () => {
    it('shows an article under products of its category, and under a linked product first', async () => {
      const parent = await asAdmin(api().post('/categories')).send({
        title: `دسته مادر ${run}`,
      });
      expect(parent.status).toBe(201);
      const child = await asAdmin(api().post('/categories')).send({
        title: `دسته فرزند ${run}`,
        parentId: parent.body.data.id,
      });
      expect(child.status).toBe(201);
      const product = await asAdmin(api().post('/products')).send({
        title: `کالای مقاله ${run}`,
        description: 'برای آزمون مقاله',
        price: 100_000,
        stock: 3,
        categoryIds: [child.body.data.id],
      });
      const other = await asAdmin(api().post('/products')).send({
        title: `کالای دیگر ${run}`,
        description: 'بی‌ربط',
        price: 100_000,
        stock: 3,
      });

      // Linked to the parent category: found through the child.
      const byCategory = await asAdmin(api().post('/articles')).send({
        title: `مقاله دسته ${run}`,
        kind: 'link',
        url: 'https://example.com/category',
        categoryIds: [parent.body.data.id],
      });
      expect(byCategory.status).toBe(201);
      expect(byCategory.body.data.categories).toEqual([
        expect.objectContaining({ id: parent.body.data.id }),
      ]);
      const byProduct = await asAdmin(api().post('/articles')).send({
        title: `مقاله کالا ${run}`,
        kind: 'link',
        url: 'https://example.com/product',
        productIds: [product.body.data.id],
      });
      expect(byProduct.status).toBe(201);

      const res = await api().get(
        `/articles/for-product/${product.body.data.id}`,
      );
      expect(res.status).toBe(200);
      expect(res.body.data.map((a: { id: number }) => a.id)).toEqual([
        byProduct.body.data.id,
        byCategory.body.data.id,
      ]);

      const none = await api().get(
        `/articles/for-product/${other.body.data.id}`,
      );
      expect(none.body.data).toEqual([]);

      // Unlinking takes it off the page.
      await asAdmin(api().patch(`/articles/${byCategory.body.data.id}`)).send({
        categoryIds: [],
      });
      const after = await api().get(
        `/articles/for-product/${product.body.data.id}`,
      );
      expect(after.body.data.map((a: { id: number }) => a.id)).toEqual([
        byProduct.body.data.id,
      ]);

      const missing = await asAdmin(api().post('/articles')).send({
        title: 'بی‌دسته',
        kind: 'link',
        url: 'https://example.com/x',
        categoryIds: [999999],
      });
      expect(missing.status).toBe(400);

      await asAdmin(api().delete(`/articles/${byCategory.body.data.id}`));
      await asAdmin(api().delete(`/articles/${byProduct.body.data.id}`));
    });
  });

  describe('social links', () => {
    it('are set in the panel and reach the storefront', async () => {
      const saved = await asAdmin(api().patch('/site-settings/social')).send({
        instagramUrl: 'https://instagram.com/maratonparts',
        telegramUrl: 'https://t.me/maratonparts',
      });
      expect(saved.status).toBe(200);
      let info = await api().get('/shop/info');
      expect(info.body.data.business).toMatchObject({
        instagramUrl: 'https://instagram.com/maratonparts',
        telegramUrl: 'https://t.me/maratonparts',
      });

      const wrong = await asAdmin(api().patch('/site-settings/social')).send({
        instagramUrl: 'javascript:alert(1)',
      });
      expect(wrong.status).toBe(400);

      // Emptied: taken off the site.
      await asAdmin(api().patch('/site-settings/social')).send({
        telegramUrl: '',
      });
      info = await api().get('/shop/info');
      expect(info.body.data.business.telegramUrl).toBeNull();

      const customer = await createAccount(app, userRoleEnum.NormalUser);
      const refused = await api()
        .patch('/site-settings/social')
        .set('Authorization', `Bearer ${customer.token}`)
        .send({ telegramUrl: '' });
      expect(refused.status).toBe(403);
    });
  });
});
