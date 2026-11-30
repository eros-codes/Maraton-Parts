import { STORE_HOST } from '../components/SeoFields';

// The storefront's address, for previewing what the panel sets there - a
// banner picture the store ships ("/banners/x.webp") lives on the store,
// not here. VITE_STORE_URL overrides it (in development, the store's port).
export const STORE_ORIGIN = (
  import.meta.env.VITE_STORE_URL ||
  (typeof window === 'undefined' ? '' : `${window.location.protocol}//${STORE_HOST}`)
).replace(/\/+$/, '');

export const onStore = (url) =>
  typeof url === 'string' && /^\/(?!\/)/.test(url) ? `${STORE_ORIGIN}${url}` : url;
