import { useEffect, useState } from 'react';
import { api } from './api';
import { peekPreloaded } from './preloaded';

const SHOP = 'ماراتون پارتز';
const DEFAULT_TITLE = `${SHOP} | تسمه تایم و بلبرینگ`;
const DEFAULT_DESCRIPTION =
  'فروشگاه اینترنتی ماراتون پارتز: تسمه تایم، بلبرینگ و قطعات خودروی سواری، سنگین و صنعتی با ارسال به سراسر ایران.';

// The titles and descriptions set in the panel (SEO settings) for the
// fixed pages, fetched once per visit and shared by every page.
let seoPages = peekPreloaded('/seo/pages') ?? null;
let seoRequest = null;
const listeners = new Set();

function loadSeoPages() {
  if (!seoRequest) {
    seoRequest = api
      .get('/seo/pages')
      .then((pages) => {
        seoPages = pages ?? {};
      })
      .catch(() => {
        seoPages = {};
      })
      .finally(() => listeners.forEach((listener) => listener()));
  }
  return seoRequest;
}

function setMeta(selector, attribute, name, content) {
  let element = document.head.querySelector(selector);
  if (!element) {
    element = document.createElement('meta');
    element.setAttribute(attribute, name);
    document.head.appendChild(element);
  }
  element.setAttribute('content', content);
}

// The page's one true address, for search engines.
function setCanonical(href) {
  let element = document.head.querySelector('link[rel="canonical"]');
  if (element?.getAttribute('href') !== href) {
    // The structured data the server wrote describes the page it opened,
    // not the one the visitor has moved on to.
    document.head
      .querySelectorAll('script[type="application/ld+json"]')
      .forEach((script) => script.remove());
  }
  if (!href) {
    element?.remove();
    return;
  }
  if (!element) {
    element = document.createElement('link');
    element.setAttribute('rel', 'canonical');
    document.head.appendChild(element);
  }
  element.setAttribute('href', href);
}

// One line, at most ~160 characters: what a search result shows.
export function summary(text, max = 160) {
  const flat = String(text ?? '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return flat.length > max ? `${flat.slice(0, max - 1).trimEnd()}…` : flat;
}

// The page's <title> and meta description (plus the matching og: tags).
//
//   usePageTitle('سبد خرید')
//   usePageTitle('همه کالاها', { seoKey: 'products' })
//   usePageTitle(product.title, { fullTitle: product.meta_title, description })
//
// `seoKey` names one of the fixed pages whose title and description can be
// set in the panel; what is set there wins over what the page passes.
// `fullTitle` is used as it is, without " | ماراتون پارتز".
// `canonical` is the page's own path ('/products?categoryId=3'). A page
// without one - the basket, a search, "not found" - is kept out of search
// results. `pending`: the page does not know yet what it is; leave the head
// as the server wrote it.
//
// The server writes the same into the HTML it sends
// (backend/src/seo/storefront-page.service.ts); this keeps it right as the
// visitor moves between pages.
export function usePageTitle(
  title,
  { seoKey, description, fullTitle, canonical, pending = false } = {},
) {
  const [, refresh] = useState(0);

  useEffect(() => {
    if (!seoKey || seoPages) return undefined;
    const listener = () => refresh((value) => value + 1);
    listeners.add(listener);
    void loadSeoPages();
    return () => listeners.delete(listener);
  }, [seoKey]);

  const configured = seoKey && seoPages ? seoPages[seoKey] : null;
  const finalTitle =
    configured?.title || fullTitle || (title ? `${title} | ${SHOP}` : DEFAULT_TITLE);
  const finalDescription = configured?.description || description || DEFAULT_DESCRIPTION;

  useEffect(() => {
    if (pending) return;
    document.title = finalTitle;
    setMeta('meta[name="description"]', 'name', 'description', finalDescription);
    setMeta('meta[property="og:title"]', 'property', 'og:title', finalTitle);
    setMeta('meta[property="og:description"]', 'property', 'og:description', finalDescription);
    const href = canonical ? `${window.location.origin}${canonical}` : null;
    setMeta(
      'meta[name="robots"]',
      'name',
      'robots',
      href ? 'index, follow, max-image-preview:large' : 'noindex, follow',
    );
    setCanonical(href);
    if (href) setMeta('meta[property="og:url"]', 'property', 'og:url', href);
  }, [finalTitle, finalDescription, canonical, pending]);
}
