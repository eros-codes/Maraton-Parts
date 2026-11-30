import { Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { SeoPage } from './entities/seo-page.entity';
import { SEO_PAGES, SEO_PAGE_KEYS, SeoPageKey } from './seo-pages';
import { Product } from '../products/entities/product.entity';
import { Category } from '../categories/entities/category.entity';
import { AuditService, AuditActor } from '../audit/audit.service';

export interface SeoPageView {
  key: SeoPageKey;
  label: string;
  path: string;
  title: string | null;
  description: string | null;
}

// The sitemap is rebuilt at most this often; search engines read it a
// few times a day at most.
const SITEMAP_TTL_MS = 60 * 60 * 1000;

const xml = (value: string) =>
  value.replace(/[<>&'"]/g, (char) =>
    char === '<'
      ? '&lt;'
      : char === '>'
        ? '&gt;'
        : char === '&'
          ? '&amp;'
          : char === "'"
            ? '&apos;'
            : '&quot;',
  );

const day = (date: Date | string | null | undefined): string | null => {
  if (!date) return null;
  const parsed = new Date(date);
  return Number.isNaN(parsed.getTime())
    ? null
    : parsed.toISOString().slice(0, 10);
};

@Injectable()
export class SeoService {
  private pagesCache: Record<
    string,
    { title: string | null; description: string | null }
  > | null = null;
  private sitemapCache: { site: string; body: string; at: number } | null =
    null;

  constructor(
    @InjectRepository(SeoPage)
    private readonly pages: Repository<SeoPage>,
    @InjectRepository(Product)
    private readonly products: Repository<Product>,
    @InjectRepository(Category)
    private readonly categories: Repository<Category>,
    private readonly config: ConfigService,
    private readonly audit: AuditService,
  ) {}

  // For the storefront: only the pages that have something set.
  async publicPages(): Promise<
    Record<string, { title: string | null; description: string | null }>
  > {
    if (!this.pagesCache) {
      const rows = await this.pages.find();
      this.pagesCache = Object.fromEntries(
        rows
          .filter((row) => row.title || row.description)
          .map((row) => [
            row.key,
            { title: row.title, description: row.description },
          ]),
      );
    }
    return this.pagesCache;
  }

  // For the panel: every page, set or not.
  async allPages(): Promise<SeoPageView[]> {
    const rows = new Map(
      (await this.pages.find()).map((row) => [row.key, row]),
    );
    return SEO_PAGE_KEYS.map((key) => ({
      key,
      label: SEO_PAGES[key].label,
      path: SEO_PAGES[key].path,
      title: rows.get(key)?.title ?? null,
      description: rows.get(key)?.description ?? null,
    }));
  }

  async updatePage(
    key: string,
    values: { title?: string | null; description?: string | null },
    actor?: AuditActor,
  ): Promise<SeoPageView> {
    if (!(SEO_PAGE_KEYS as string[]).includes(key)) {
      throw new NotFoundException(`No storefront page "${key}"`);
    }
    const before = await this.pages.findOneBy({ key });
    const next = {
      key,
      title:
        values.title !== undefined ? values.title : (before?.title ?? null),
      description:
        values.description !== undefined
          ? values.description
          : (before?.description ?? null),
    };
    await this.pages.upsert(next, ['key']);
    this.pagesCache = null;
    await this.audit.record({
      action: 'seo.page_updated',
      entityType: 'seo',
      entityId: null,
      actor,
      changes: { key, title: next.title, description: next.description },
    });
    const page = SEO_PAGES[key as SeoPageKey];
    return {
      key: key as SeoPageKey,
      label: page.label,
      path: page.path,
      title: next.title,
      description: next.description,
    };
  }

  // The storefront's public address: FRONTEND_URL, or the host the request
  // reached (nginx passes the store's own host through).
  siteUrl(fallbackHost: string, protocol: string): string {
    const configured = this.config.get<string>('FRONTEND_URL');
    if (configured) return configured.replace(/\/+$/, '');
    return `${protocol}://${fallbackHost}`;
  }

  robots(site: string): string {
    return [
      'User-agent: *',
      // Personal and transactional pages: nothing for a search engine.
      'Disallow: /account',
      'Disallow: /cart',
      'Disallow: /checkout',
      'Disallow: /payment-',
      'Disallow: /login',
      'Disallow: /register',
      'Disallow: /forgot-password',
      'Disallow: /favorites',
      // Filtered and sorted copies of the listing are endless; the plain
      // category pages are in the sitemap.
      'Disallow: /*?*sort=',
      'Disallow: /*?*search=',
      '',
      `Sitemap: ${site}/sitemap.xml`,
      '',
    ].join('\n');
  }

  async sitemap(site: string): Promise<string> {
    const cached = this.sitemapCache;
    if (
      cached &&
      cached.site === site &&
      Date.now() - cached.at < SITEMAP_TTL_MS
    ) {
      return cached.body;
    }

    const [products, categories] = await Promise.all([
      this.products.find({
        where: { is_published: true },
        select: { id: true, slug: true, updated_at: true },
        order: { id: 'ASC' },
      }),
      this.categories.find({ select: { id: true }, order: { id: 'ASC' } }),
    ]);

    const urls: Array<{
      loc: string;
      lastmod?: string | null;
      priority: string;
    }> = [
      { loc: `${site}/`, priority: '1.0' },
      { loc: `${site}/products`, priority: '0.9' },
      ...categories.map((category) => ({
        loc: `${site}/products?categoryId=${category.id}`,
        priority: '0.8',
      })),
      ...products.map((product) => ({
        loc: `${site}/product/${encodeURIComponent(product.slug)}`,
        lastmod: day(product.updated_at),
        priority: '0.7',
      })),
      ...(['contact', 'terms', 'privacy', 'return-policy'] as const).map(
        (key) => ({
          loc: `${site}${SEO_PAGES[key].path}`,
          priority: '0.3',
        }),
      ),
    ];

    const body =
      '<?xml version="1.0" encoding="UTF-8"?>\n' +
      '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
      urls
        .map(
          (url) =>
            `  <url><loc>${xml(url.loc)}</loc>${url.lastmod ? `<lastmod>${url.lastmod}</lastmod>` : ''}<priority>${url.priority}</priority></url>`,
        )
        .join('\n') +
      '\n</urlset>\n';

    this.sitemapCache = { site, body, at: Date.now() };
    return body;
  }
}
