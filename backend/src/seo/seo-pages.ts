// The storefront pages whose search-result title and description the
// panel can set. Products carry their own (meta_title, meta_description);
// these are the fixed pages. The key is what the storefront asks for.
export const SEO_PAGES = {
  home: { label: 'صفحهٔ اصلی', path: '/' },
  products: { label: 'همهٔ کالاها', path: '/products' },
  contact: { label: 'تماس با ما', path: '/contact' },
  terms: { label: 'قوانین و مقررات', path: '/terms' },
  privacy: { label: 'حریم خصوصی', path: '/privacy' },
  'return-policy': { label: 'شرایط مرجوعی', path: '/return-policy' },
} as const;

export const SITE_NAME = 'ماراتون پارتز';
export const DEFAULT_TITLE = `${SITE_NAME} | تسمه تایم و بلبرینگ`;
export const DEFAULT_DESCRIPTION =
  'فروشگاه اینترنتی ماراتون پارتز: تسمه تایم، بلبرینگ و قطعات خودروی سواری، سنگین و صنعتی با ارسال به سراسر ایران.';

export type SeoPageKey = keyof typeof SEO_PAGES;

export const SEO_PAGE_KEYS = Object.keys(SEO_PAGES) as SeoPageKey[];

// What search engines show: about 60 characters of title and 160 of
// description before they cut it off.
export const SEO_TITLE_MAX = 70;
export const SEO_DESCRIPTION_MAX = 170;
