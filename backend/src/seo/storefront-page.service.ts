import { Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ArticlesService } from '../content/articles.service';
import { BannersService } from '../content/banners.service';
import { SiteSettingsService } from '../content/site-settings.service';
import { BrandsService } from '../brands/brands.service';
import {
  CategoriesService,
  type CategoryNode,
} from '../categories/categories.service';
import { isDemoMode } from '../common/demo/demo-accounts';
import { FilterProductDto } from '../products/dto/filter-product.dto';
import type { Product } from '../products/entities/product.entity';
import { ProductsService } from '../products/products.service';
import { escapeHtml, summarise } from '../shop/link-preview';
import { buildShopInfo, type ShopInfo } from '../shop/shop-info';
import {
  DEFAULT_DESCRIPTION,
  DEFAULT_TITLE,
  SEO_PAGES,
  SITE_NAME,
  type SeoPageKey,
} from './seo-pages';
import { absoluteUrl, SeoService } from './seo.service';
import {
  type PageHead,
  type PageParts,
  type PreloadImage,
  renderPage,
} from './page-html';
import { StorefrontTemplate } from './storefront-template';

export interface RenderedPage {
  status: number;
  html: string;
}

type Data = Record<string, unknown>;
type Trail = Array<{ name: string; path: string }>;

// Long enough to absorb a burst of visitors, short enough that nobody in
// the panel wonders where their edit is.
const PAGE_TTL_MS = 10_000;
const MAX_CACHED_PAGES = 300;

const LISTING_PAGE_SIZE = 24; // as in front/src/pages/Products.jsx
const HOME_ROW_SIZE = 10; // as in front/src/pages/Home.jsx

const OG_IMAGE = { path: '/og-image.jpg', width: 1200, height: 630 };

// Personal and transactional pages: the app shows them, search engines
// have no use for them. The titles are the app's own.
const PRIVATE_PAGES: Array<[RegExp, string]> = [
  [/^\/cart$/, 'سبد خرید'],
  [/^\/checkout$/, 'تکمیل خرید'],
  [/^\/favorites$/, 'علاقه‌مندی‌ها'],
  [/^\/login$/, 'ورود'],
  [/^\/register$/, 'ثبت‌نام'],
  [/^\/forgot-password$/, 'بازیابی رمز عبور'],
  [/^\/payment-(success|failed|refunded|pending)$/, 'نتیجه پرداخت'],
  [
    /^\/account(\/(orders(\/\d+)?|returns|tickets(\/(new|\d+))?|addresses|wallet|favorites|password|partner))?$/,
    'حساب کاربری',
  ],
];

const INFO_PAGES: Record<string, { key: SeoPageKey; title: string }> = {
  '/contact': { key: 'contact', title: 'تماس با ما' },
  '/terms': { key: 'terms', title: 'قوانین و مقررات' },
  '/privacy': { key: 'privacy', title: 'حریم خصوصی' },
  '/return-policy': { key: 'return-policy', title: 'شرایط مرجوعی' },
};

// Parameters that narrow or reorder a listing without making it a page of
// its own.
const FILTER_PARAMS = [
  'minPrice',
  'maxPrice',
  'inStock',
  'onSale',
  'attributeOptions',
];

const positiveInt = (value: string | null): number | null => {
  const parsed = Number(value);
  return value !== null && /^\d{1,9}$/.test(value) && parsed > 0
    ? parsed
    : null;
};

const link = (href: string, text: string) =>
  `<a href="${escapeHtml(href)}">${escapeHtml(text)}</a>`;

const list = (items: string[]) =>
  items.length ? `<ul>${items.map((i) => `<li>${i}</li>`).join('')}</ul>` : '';

const toman = (amount: number) => `${amount.toLocaleString('fa-IR')} تومان`;

// The storefront is a single-page app: on its own it answers every address
// with the same empty page and status 200, and fills it in from the
// browser. This gives each address its own <head> - title, description,
// canonical address, structured data - before any script runs, a real 404
// for what does not exist, and the data the page opens with, so its first
// paint does not wait for a round of API calls.
@Injectable()
export class StorefrontPageService {
  private readonly cache = new Map<
    string,
    { at: number; page: Promise<RenderedPage> }
  >();

  constructor(
    private readonly config: ConfigService,
    private readonly template: StorefrontTemplate,
    private readonly seo: SeoService,
    private readonly products: ProductsService,
    private readonly categories: CategoriesService,
    private readonly brands: BrandsService,
    private readonly banners: BannersService,
    private readonly articles: ArticlesService,
    private readonly settings: SiteSettingsService,
  ) {}

  // `url` is the address on the store: "/product/x?utm_source=y".
  async render(url: string, site: string): Promise<RenderedPage> {
    const key = `${site} ${url}`;
    const cached = this.cache.get(key);
    if (cached && Date.now() - cached.at < PAGE_TTL_MS) return cached.page;

    const page = this.build(url, site);
    this.cache.delete(key);
    this.cache.set(key, { at: Date.now(), page });
    if (this.cache.size > MAX_CACHED_PAGES) {
      // The oldest: a Map keeps insertion order.
      this.cache.delete(this.cache.keys().next().value as string);
    }
    // A failure is not remembered.
    page.catch(() => this.cache.delete(key));
    return page;
  }

  private async build(url: string, site: string): Promise<RenderedPage> {
    const { pathname, searchParams } = new URL(`http://store.local${url}`);
    const path = pathname.replace(/\/+$/, '') || '/';

    const [template, tree, brands, social, articles, seoPages] =
      await Promise.all([
        this.template.read(),
        this.categories.findTree(),
        this.brands.findAll({ page: 1, limit: 10 }),
        this.settings.socialLinks(),
        this.articles.listActive(),
        this.seo.publicPages(),
      ]);
    const shop = buildShopInfo(this.config, social);
    // What the header and footer of every page ask for.
    const shared: Data = {
      '/categories/tree': tree,
      '/brands': brands,
      '/shop/info': shop,
      '/articles': articles,
      '/seo/pages': seoPages,
    };

    const context = { site, path, params: searchParams, tree, shop, seoPages };
    const { status, parts } = await this.route(context);
    return {
      status,
      html: renderPage(template, {
        ...parts,
        data: { ...shared, ...parts.data },
        noscript:
          parts.noscript +
          list(tree.map((c) => link(`/products?categoryId=${c.id}`, c.title))),
      }),
    };
  }

  private async route(
    context: Context,
  ): Promise<{ status: number; parts: PageParts }> {
    const { path } = context;
    if (path === '/') return ok(await this.home(context));
    if (path === '/products') {
      const listing = await this.listing(context);
      return listing ? ok(listing) : this.notFound(context);
    }
    const slug = /^\/product\/([^/]+)$/.exec(path)?.[1];
    if (slug) {
      const product = await this.product(context, slug);
      return product ? ok(product) : this.notFound(context);
    }
    if (INFO_PAGES[path]) return ok(this.info(context, INFO_PAGES[path]));

    const own = PRIVATE_PAGES.find(([pattern]) => pattern.test(path));
    if (own) {
      return ok({
        head: this.head(context, {
          title: `${own[1]} | ${SITE_NAME}`,
          index: false,
        }),
        data: {},
        noscript: `<h1>${own[1]}</h1>`,
      });
    }
    return this.notFound(context);
  }

  private notFound(context: Context): { status: number; parts: PageParts } {
    return {
      status: 404,
      parts: {
        head: this.head(context, {
          title: `صفحه پیدا نشد | ${SITE_NAME}`,
          index: false,
        }),
        data: {},
        noscript: `<h1>صفحه پیدا نشد</h1><p>${link('/', SITE_NAME)}</p>`,
      },
    };
  }

  private async home(context: Context): Promise<PageParts> {
    const { site, shop, seoPages } = context;
    const row = (query: Partial<FilterProductDto>) =>
      this.products.findAll(
        Object.assign(new FilterProductDto(), query, { limit: HOME_ROW_SIZE }),
      );
    const [banners, bestSellers, onSale, newest] = await Promise.all([
      this.banners.listActive(),
      row({ sortBy: 'best_selling', sortOrder: 'DESC' }),
      row({ onSale: 'true' }),
      row({ sortBy: 'created_at', sortOrder: 'DESC' }),
    ]);

    const description = seoPages.home?.description || DEFAULT_DESCRIPTION;
    const business = shop.business;
    const sameAs = [business.instagramUrl, business.telegramUrl].filter(
      Boolean,
    );
    const organization = {
      '@context': 'https://schema.org',
      '@type': 'OnlineStore',
      '@id': `${site}/#organization`,
      name: SITE_NAME,
      alternateName: 'Maraton Parts',
      url: `${site}/`,
      logo: `${site}/apple-touch-icon.png`,
      image: `${site}${OG_IMAGE.path}`,
      description,
      ...(business.legalName ? { legalName: business.legalName } : {}),
      ...(business.email ? { email: business.email } : {}),
      ...(business.phone ? { telephone: business.phone } : {}),
      ...(business.address
        ? {
            address: {
              '@type': 'PostalAddress',
              streetAddress: business.address,
              addressCountry: 'IR',
            },
          }
        : {}),
      ...(sameAs.length ? { sameAs } : {}),
    };
    const website = {
      '@context': 'https://schema.org',
      '@type': 'WebSite',
      name: SITE_NAME,
      alternateName: 'Maraton Parts',
      url: `${site}/`,
      inLanguage: 'fa-IR',
      publisher: { '@id': `${site}/#organization` },
    };

    const hero = banners[0]?.image_url;
    return {
      head: this.head(context, {
        title: seoPages.home?.title || DEFAULT_TITLE,
        description,
        canonical: '/',
        jsonLd: [organization, website],
        preloadImage: hero ? { href: hero } : undefined,
      }),
      data: {
        '/banners': banners,
        [`/products?sortBy=best_selling&sortOrder=DESC&limit=${HOME_ROW_SIZE}`]:
          bestSellers,
        [`/products?onSale=true&limit=${HOME_ROW_SIZE}`]: onSale,
        [`/products?sortBy=created_at&sortOrder=DESC&limit=${HOME_ROW_SIZE}`]:
          newest,
      },
      noscript:
        `<h1>${escapeHtml(SITE_NAME)}</h1><p>${escapeHtml(description)}</p>` +
        this.productLinks([...bestSellers.items, ...newest.items]),
    };
  }

  // null: a category or brand that does not exist, or a page past the end.
  private async listing(context: Context): Promise<PageParts | null> {
    const { params, tree, seoPages } = context;
    const categoryParam = params.get('categoryId');
    const brandParam = params.get('brandId');
    const search = params.get('search')?.trim();
    const page = positiveInt(params.get('page')) ?? 1;

    const trail = categoryParam
      ? pathTo(tree, positiveInt(categoryParam))
      : null;
    if (categoryParam && !trail) return null;
    const category = trail?.[trail.length - 1];

    const brandId = positiveInt(brandParam);
    if (brandParam && !brandId) return null;
    const brand = brandId ? await orNull(this.brands.findOne(brandId)) : null;
    if (brandId && !brand) return null;

    const filtered = FILTER_PARAMS.some((name) => params.get(name));
    const data: Data = {};
    let items: Product[] = [];
    let empty = false;
    if (!filtered && !search) {
      const query = Object.assign(new FilterProductDto(), {
        page,
        limit: LISTING_PAGE_SIZE,
        ...(category ? { categoryId: category.id } : {}),
        ...(brand ? { brandId: brand.id } : {}),
        sortBy: 'created_at',
        sortOrder: 'DESC',
      } satisfies Partial<FilterProductDto>);
      const result = await this.products.findAll(query);
      if (page > 1 && page > result.totalPages) return null;
      items = result.items;
      empty = result.total === 0;
      if (!params.get('sortBy') && !params.get('sortOrder')) {
        const key = new URLSearchParams(
          Object.entries(query)
            // The DTO's unset filters are there as undefined.
            .filter(([, value]) => value !== undefined)
            .map(([name, value]) => [name, String(value)]),
        );
        data[`/products?${key.toString()}`] = result;
      }
    }

    // The same words the app writes (front/src/pages/Products.jsx).
    const name = category
      ? brand
        ? `${category.title} ${brand.title}`
        : category.title
      : brand
        ? `محصولات ${brand.title}`
        : null;
    const heading = search ? `جستجوی «${search}»` : (name ?? 'همه کالاها');
    const pageSuffix =
      page > 1 ? ` - صفحه ${page.toLocaleString('fa-IR')}` : '';
    const plain = !search && !name;
    const title =
      (plain && !pageSuffix && seoPages.products?.title) ||
      `${heading}${pageSuffix} | ${SITE_NAME}`;
    const description =
      (plain && seoPages.products?.description) ||
      (name
        ? `خرید ${name} از ${SITE_NAME}، با قیمت روز و ارسال به سراسر ایران.`
        : DEFAULT_DESCRIPTION);

    const own = new URLSearchParams();
    if (category) own.set('categoryId', String(category.id));
    if (brand) own.set('brandId', String(brand.id));
    if (page > 1 && !filtered && !search) own.set('page', String(page));
    const query = own.toString();

    const crumbs: Trail = [
      { name: 'خانه', path: '/' },
      { name: 'فروشگاه', path: '/products' },
      ...(trail ?? []).map((node) => ({
        name: node.title,
        path: `/products?categoryId=${node.id}`,
      })),
    ];
    return {
      head: this.head(context, {
        title,
        description,
        // A search result is not a page worth indexing; everything else is
        // the plain listing it narrows.
        canonical: search ? null : `/products${query ? `?${query}` : ''}`,
        index: !search && !empty,
        jsonLd: search ? [] : [breadcrumbs(context.site, crumbs)],
      }),
      data,
      noscript: `<h1>${escapeHtml(heading)}</h1>` + this.productLinks(items),
    };
  }

  private async product(
    context: Context,
    rawSlug: string,
  ): Promise<PageParts | null> {
    const { site, tree, shop } = context;
    let slug: string;
    try {
      slug = decodeURIComponent(rawSlug);
    } catch {
      return null;
    }
    const product = await orNull(
      /^\d+$/.test(slug)
        ? this.products.findOne(Number(slug))
        : this.products.findBySlug(slug),
    );
    if (!product) return null;

    const path = `/product/${encodeURIComponent(product.slug)}`;
    const price = product.effectivePrice();
    const inStock = Number(product.stock) > 0;
    const description =
      product.meta_description ||
      summarise(product.description, 160) ||
      DEFAULT_DESCRIPTION;
    const images = (product.images ?? []).map((image) =>
      absoluteUrl(image.url, site),
    );
    const categoryId = product.categories?.[0]?.id;
    const trail = categoryId ? (pathTo(tree, categoryId) ?? []) : [];

    const schema = {
      '@context': 'https://schema.org',
      '@type': 'Product',
      '@id': `${site}${path}#product`,
      name: product.title,
      description: summarise(product.description, 5000) || product.title,
      url: `${site}${path}`,
      sku: String(product.id),
      ...(images.length ? { image: images } : {}),
      ...(product.brand
        ? { brand: { '@type': 'Brand', name: product.brand.title } }
        : {}),
      ...(trail.length
        ? { category: trail.map((node) => node.title).join(' > ') }
        : {}),
      // The demo's reviews are made up; claiming them to a search engine
      // is what gets a shop's rich results taken away.
      ...(Number(product.rating_count) > 0 && !isDemoMode()
        ? {
            aggregateRating: {
              '@type': 'AggregateRating',
              ratingValue: Number(product.rating_avg),
              reviewCount: Number(product.rating_count),
              bestRating: 5,
              worstRating: 1,
            },
          }
        : {}),
      offers: {
        '@type': 'Offer',
        url: `${site}${path}`,
        // schema.org wants an ISO currency, and the toman has no code: the
        // same price in rials.
        priceCurrency: 'IRR',
        price: price * 10,
        priceSpecification: {
          '@type': 'UnitPriceSpecification',
          priceCurrency: 'IRR',
          price: price * 10,
          valueAddedTaxIncluded: shop.taxRatePercent === 0,
        },
        availability: `https://schema.org/${inStock ? 'InStock' : 'OutOfStock'}`,
        itemCondition: 'https://schema.org/NewCondition',
        seller: { '@type': 'Organization', name: SITE_NAME },
      },
    };
    const crumbs: Trail = [
      { name: 'خانه', path: '/' },
      { name: 'فروشگاه', path: '/products' },
      ...trail.map((node) => ({
        name: node.title,
        path: `/products?categoryId=${node.id}`,
      })),
      { name: product.title, path },
    ];

    const priceLine = inStock ? toman(price) : 'فعلاً موجود نیست';
    return {
      head: this.head(context, {
        title: product.meta_title || `${product.title} | ${SITE_NAME}`,
        description,
        canonical: path,
        ogType: 'product',
        image: images[0] ? { url: images[0] } : undefined,
        jsonLd: [schema, breadcrumbs(site, crumbs)],
        preloadImage: galleryImage(product),
      }),
      data: {
        [`/products/${/^\d+$/.test(slug) ? slug : `slug/${slug}`}`]: product,
        [`/articles/for-product/${product.id}`]: await this.articles.forProduct(
          product.id,
        ),
      },
      noscript:
        `<h1>${escapeHtml(product.title)}</h1><p>${escapeHtml(priceLine)}</p>` +
        `<p>${escapeHtml(product.description ?? '')}</p>`,
    };
  }

  private info(
    context: Context,
    page: { key: SeoPageKey; title: string },
  ): PageParts {
    const set = context.seoPages[page.key];
    return {
      head: this.head(context, {
        title: set?.title || `${page.title} | ${SITE_NAME}`,
        description:
          set?.description ||
          `${page.title} در فروشگاه اینترنتی ${SITE_NAME}، تسمه تایم و بلبرینگ.`,
        canonical: SEO_PAGES[page.key].path,
        jsonLd: [
          breadcrumbs(context.site, [
            { name: 'خانه', path: '/' },
            { name: page.title, path: SEO_PAGES[page.key].path },
          ]),
        ],
      }),
      data: {},
      noscript: `<h1>${page.title}</h1>`,
    };
  }

  private head(
    { site }: Context,
    values: {
      title: string;
      description?: string;
      canonical?: string | null;
      index?: boolean;
      ogType?: PageHead['ogType'];
      image?: { url: string };
      jsonLd?: object[];
      preloadImage?: PreloadImage;
    },
  ): PageHead {
    return {
      title: values.title,
      description: values.description ?? DEFAULT_DESCRIPTION,
      canonical: values.canonical ? `${site}${values.canonical}` : null,
      index: values.index ?? true,
      ogType: values.ogType ?? 'website',
      image: values.image ?? {
        url: `${site}${OG_IMAGE.path}`,
        width: OG_IMAGE.width,
        height: OG_IMAGE.height,
      },
      jsonLd: values.jsonLd ?? [],
      preloadImage: values.preloadImage,
    };
  }

  private productLinks(products: Product[]): string {
    const seen = new Map(products.map((product) => [product.id, product]));
    return list(
      [...seen.values()].map((product) =>
        link(`/product/${encodeURIComponent(product.slug)}`, product.title),
      ),
    );
  }
}

interface Context {
  site: string;
  path: string;
  params: URLSearchParams;
  tree: CategoryNode[];
  shop: ShopInfo;
  seoPages: Record<
    string,
    { title: string | null; description: string | null }
  >;
}

const ok = (parts: PageParts) => ({ status: 200, parts });

async function orNull<T>(work: Promise<T>): Promise<T | null> {
  try {
    return await work;
  } catch (error) {
    if (error instanceof NotFoundException) return null;
    throw error;
  }
}

// From a top-level category down to this one.
function pathTo(
  nodes: CategoryNode[],
  id: number | null,
): CategoryNode[] | null {
  for (const node of nodes) {
    if (node.id === id) return [node];
    const below = pathTo(node.children, id);
    if (below) return [node, ...below];
  }
  return null;
}

function breadcrumbs(site: string, trail: Trail): object {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: trail.map((step, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: step.name,
      item: `${site}${step.path}`,
    })),
  };
}

// The picture the product page opens with, asked for exactly as its <img>
// does (front/src/pages/ProductDetail.jsx), so the browser fetches it once.
function galleryImage(product: Product): PreloadImage | undefined {
  const image = product.images?.[0];
  if (!image) return undefined;
  const sizes = image.sizes ?? [];
  if (!sizes.length) return { href: image.url };
  return {
    href: (sizes.find((s) => s.width >= 800) ?? sizes[sizes.length - 1]).url,
    srcset: sizes.map((s) => `${s.url} ${s.width}w`).join(', '),
    sizes: '(max-width: 900px) 100vw, 640px',
  };
}
