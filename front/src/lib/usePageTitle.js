import { useEffect, useState } from 'react';
import { api } from './api';

const SHOP = 'ماراتون پارتز';
const DEFAULT_TITLE = `${SHOP} | تسمه تایم و بلبرینگ`;
const DEFAULT_DESCRIPTION =
  'فروشگاه اینترنتی ماراتون پارتز: تسمه تایم، بلبرینگ و قطعات خودروی سواری، سنگین و صنعتی با ارسال به سراسر ایران.';

// The titles and descriptions set in the panel (SEO settings) for the
// fixed pages, fetched once per visit and shared by every page.
let seoPages = null;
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
export function usePageTitle(title, { seoKey, description, fullTitle } = {}) {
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
    document.title = finalTitle;
    setMeta('meta[name="description"]', 'name', 'description', finalDescription);
    setMeta('meta[property="og:title"]', 'property', 'og:title', finalTitle);
    setMeta('meta[property="og:description"]', 'property', 'og:description', finalDescription);
  }, [finalTitle, finalDescription]);
}
