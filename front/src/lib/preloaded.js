// The API answers a page opens with, written into its HTML by the server
// (backend/src/seo/storefront-page.service.ts), keyed by API path. The app
// reads them instead of asking again, so the first paint does not wait for a
// round of requests. In development, or if the server sent the plain page,
// there are none and everything is fetched as usual.
const store = new Map();

// The parameters' order does not matter to the API, so not here either.
const normalise = (path) => {
  const [pathname, query] = path.split('?');
  if (!query) return decode(pathname);
  const params = new URLSearchParams(query);
  params.sort();
  return `${decode(pathname)}?${params}`;
};

const decode = (pathname) => {
  try {
    return decodeURIComponent(pathname);
  } catch {
    return pathname;
  }
};

if (typeof document !== 'undefined') {
  const element = document.getElementById('preloaded');
  if (element) {
    try {
      Object.entries(JSON.parse(element.textContent)).forEach(([path, data]) =>
        store.set(normalise(path), data),
      );
    } catch {
      // Unreadable: fetch as usual.
    }
    element.remove();
    // For the page being opened, not for one visited minutes later.
    setTimeout(() => store.clear(), 10_000);
  }
}

// What the server sent for this path, or undefined. Leaves it in place: a
// component's first render may read it before the request that takes it.
export const peekPreloaded = (path) => store.get(normalise(path));

// The same, once: the next request for it goes to the API.
export function takePreloaded(path) {
  const key = normalise(path);
  const data = store.get(key);
  store.delete(key);
  return data;
}
