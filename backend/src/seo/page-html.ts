import { escapeHtml } from '../shop/link-preview';
import { SITE_NAME } from './seo-pages';

export interface PreloadImage {
  href: string;
  srcset?: string;
  sizes?: string;
}

export interface PageHead {
  title: string;
  description: string;
  // The page's one true address; null on pages that should not be indexed.
  canonical: string | null;
  index: boolean;
  ogType: 'website' | 'product';
  image: { url: string; width?: number; height?: number };
  // schema.org objects, one <script type="application/ld+json"> each.
  jsonLd: object[];
  preloadImage?: PreloadImage;
}

export interface PageParts {
  head: PageHead;
  // API answers the page would ask for first, keyed by path. The app reads
  // them instead of making the requests (front/src/lib/preloaded.js).
  data: Record<string, unknown>;
  // Shown to visitors - and crawlers - that run no JavaScript.
  noscript: string;
}

// JSON inside a <script> element. "<" is the only way out of one; the two
// line separators are legal JSON but were not legal JavaScript.
export function scriptJson(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

// What the template says about every page, replaced below by what this page
// says about itself.
const GENERIC_HEAD = [
  /<title>[\s\S]*?<\/title>\s*/i,
  /<meta\s+name="description"[\s\S]*?\/?>\s*/i,
  /<meta\s+name="twitter:[\s\S]*?\/?>\s*/gi,
  /<meta\s+property="og:[\s\S]*?\/?>\s*/gi,
];

export function renderPage(template: string, page: PageParts): string {
  const { head } = page;
  const title = escapeHtml(head.title);
  const description = escapeHtml(head.description);
  const image = escapeHtml(head.image.url);

  const tags = [
    `<title>${title}</title>`,
    `<meta name="description" content="${description}" />`,
    `<meta name="robots" content="${head.index ? 'index, follow, max-image-preview:large' : 'noindex, follow'}" />`,
    ...(head.canonical
      ? [
          `<link rel="canonical" href="${escapeHtml(head.canonical)}" />`,
          `<meta property="og:url" content="${escapeHtml(head.canonical)}" />`,
        ]
      : []),
    `<meta property="og:type" content="${head.ogType}" />`,
    '<meta property="og:locale" content="fa_IR" />',
    `<meta property="og:site_name" content="${escapeHtml(SITE_NAME)}" />`,
    `<meta property="og:title" content="${title}" />`,
    `<meta property="og:description" content="${description}" />`,
    `<meta property="og:image" content="${image}" />`,
    ...(head.image.width && head.image.height
      ? [
          `<meta property="og:image:width" content="${head.image.width}" />`,
          `<meta property="og:image:height" content="${head.image.height}" />`,
        ]
      : []),
    '<meta name="twitter:card" content="summary_large_image" />',
    ...(head.preloadImage ? [preload(head.preloadImage)] : []),
    ...head.jsonLd.map(
      (entry) =>
        `<script type="application/ld+json">${scriptJson(entry)}</script>`,
    ),
  ].join('\n    ');

  // Replacement functions, not strings: "$&" typed into a product's
  // description must stay two characters.
  let html = template;
  for (const pattern of GENERIC_HEAD) html = html.replace(pattern, () => '');
  html = html.replace('</head>', () => `${tags}\n  </head>`);
  return html.replace(
    '</body>',
    () =>
      `<noscript>${page.noscript}</noscript>\n` +
      `    <script type="application/json" id="preloaded">${scriptJson(page.data)}</script>\n  </body>`,
  );
}

function preload(image: PreloadImage): string {
  return (
    `<link rel="preload" as="image" fetchpriority="high" href="${escapeHtml(image.href)}"` +
    (image.srcset ? ` imagesrcset="${escapeHtml(image.srcset)}"` : '') +
    (image.sizes ? ` imagesizes="${escapeHtml(image.sizes)}"` : '') +
    ' />'
  );
}
