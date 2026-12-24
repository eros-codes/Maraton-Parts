import { INestApplication } from '@nestjs/common';
import { mkdtempSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { assertDisposableTestDatabase } from './assert-test-database';
import { bootApp } from './shop-helpers';
import { Product } from '../src/products/entities/product.entity';
import { Category } from '../src/categories/entities/category.entity';

assertDisposableTestDatabase();

const TEMPLATE = `<!doctype html>
<html lang="fa" dir="rtl">
  <head>
    <meta
      name="description"
      content="generic"
    />
    <title>generic</title>
    <meta property="og:title" content="generic" />
    <script type="module" src="/assets/index-abc.js"></script>
  </head>
  <body>
    <div id="root"></div>
  </body>
</html>`;

// The storefront's pages as nginx gets them from the API: each with its own
// title, canonical address and structured data, and a real 404.
describe('Server-written storefront pages (e2e)', () => {
  let app: INestApplication;
  let dataSource: DataSource;
  let dist: string;
  const stamp = `${Date.now()}`;

  const page = (path: string) =>
    request(app.getHttpServer())
      .get(`/seo/page${path}`)
      .set('Host', 'shop.e2e.test');
  const canonicalOf = (html: string) =>
    /<link rel="canonical" href="([^"]*)"/.exec(html)?.[1];
  const structured = (html: string) =>
    [
      ...html.matchAll(
        /<script type="application\/ld\+json">([\s\S]*?)<\/script>/g,
      ),
    ].map((match) => JSON.parse(match[1]) as Record<string, any>);
  const preloaded = (html: string) =>
    JSON.parse(
      /id="preloaded">([\s\S]*?)<\/script>/.exec(html)?.[1] ?? 'null',
    ) as Record<string, any>;

  async function product(overrides: Partial<Product> = {}) {
    const repo = dataSource.getRepository(Product);
    const slug = `e2e-page-${stamp}-${Math.floor(Math.random() * 1e6)}`;
    return repo.save(
      repo.create({
        title: `کالای صفحه ${slug}`,
        slug,
        description: 'توضیح کالا',
        price: 250_000,
        stock: 3,
        weight_grams: 100,
        is_published: true,
        ...overrides,
      }),
    );
  }

  beforeAll(async () => {
    dist = mkdtempSync(join(tmpdir(), 'front-dist-'));
    writeFileSync(join(dist, 'index.html'), TEMPLATE);
    process.env.FRONT_DIST_DIR = dist;
    app = await bootApp();
    dataSource = app.get(DataSource);
  }, 60_000);

  afterAll(async () => {
    await app?.close();
    delete process.env.FRONT_DIST_DIR;
    rmSync(dist, { recursive: true, force: true });
  });

  it('gives the home page one title, a canonical address and its data', async () => {
    const res = await page('/');
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toContain('text/html');
    expect(res.headers['cache-control']).toBe('no-cache');
    expect(res.text.match(/<title>/g)).toHaveLength(1);
    expect(res.text).not.toContain('generic');
    expect(res.text).toContain('/assets/index-abc.js');
    expect(canonicalOf(res.text)).toMatch(/^https?:\/\/[^/]+\/$/);
    expect(structured(res.text).map((entry) => entry['@type'])).toEqual([
      'OnlineStore',
      'WebSite',
    ]);
    expect(Object.keys(preloaded(res.text))).toEqual(
      expect.arrayContaining(['/banners', '/categories/tree', '/shop/info']),
    );
  });

  it('describes a product, with the price in rials', async () => {
    const item = await product();
    const res = await page(`/product/${item.slug}?utm_source=x`);
    expect(res.status).toBe(200);
    expect(canonicalOf(res.text)).toMatch(new RegExp(`/product/${item.slug}$`));
    const schema = structured(res.text).find((e) => e['@type'] === 'Product');
    expect(schema?.offers).toMatchObject({
      price: 2_500_000,
      priceCurrency: 'IRR',
      availability: 'https://schema.org/InStock',
    });
    // No reviews, so none are claimed.
    expect(schema?.aggregateRating).toBeUndefined();
    const data = preloaded(res.text)[`/products/slug/${item.slug}`];
    expect(data.id).toBe(item.id);
    // What only partners may see stays out of a public page.
    expect(res.text).not.toContain('wholesale_price');
  });

  it('cannot be broken out of by what is typed in the panel', async () => {
    const item = await product({
      title: `"><script>alert(1)</script> $& ${stamp}`,
      description: '</script><script>alert(2)</script>',
    });
    const res = await page(`/product/${item.slug}`);
    expect(res.text).not.toContain('<script>alert');
    expect(preloaded(res.text)[`/products/slug/${item.slug}`].title).toBe(
      item.title,
    );
  });

  it('answers 404 for what is not there, drafts included', async () => {
    const draft = await product({ is_published: false });
    for (const path of [
      '/product/no-such-product',
      `/product/${draft.slug}`,
      '/product/%25',
      '/no-such-page',
      '/products?categoryId=999999',
      '/products?categoryId=abc',
      '/products?brandId=999999',
      '/products?page=9999',
    ]) {
      const res = await page(path);
      expect([path, res.status]).toEqual([path, 404]);
      expect(res.text).toContain('content="noindex, follow"');
      expect(canonicalOf(res.text)).toBeUndefined();
    }
  });

  it('names one address for every copy of a listing', async () => {
    const categories = dataSource.getRepository(Category);
    const category = await categories.save(
      categories.create({ title: `دسته ${stamp}`, slug: `page-${stamp}` }),
    );
    await product({ categories: [category] });
    const own = `/products?categoryId=${category.id}`;

    // Keyed exactly as the app asks for it, or it would be fetched again.
    const listing = preloaded((await page(own)).text)[
      `/products?page=1&limit=24&categoryId=${category.id}&sortBy=created_at&sortOrder=DESC`
    ];
    expect(listing.total).toBe(1);

    for (const path of [
      own,
      `${own}&sortBy=price&sortOrder=ASC`,
      `${own}&inStock=true&minPrice=5`,
      `/products?utm_source=x&categoryId=${category.id}`,
    ]) {
      const res = await page(path);
      expect(res.status).toBe(200);
      expect(canonicalOf(res.text)?.endsWith(own)).toBe(true);
      expect(res.text).toContain(`<title>دسته ${stamp} | `);
      expect(res.text).toContain('content="index, follow');
    }
  });

  it('keeps searches and personal pages out of the index', async () => {
    for (const path of [
      '/products?search=دایکو',
      '/cart',
      '/checkout',
      '/account/orders/12',
      '/login',
    ]) {
      const res = await page(encodeURI(path));
      expect([path, res.status]).toEqual([path, 200]);
      expect(res.text).toContain('content="noindex, follow"');
    }
  });
});
