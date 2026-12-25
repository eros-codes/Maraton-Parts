import { useEffect, useState } from 'react';
import { api } from './api';
import { peekPreloaded } from './preloaded';

// What the panel edits on the storefront: the hero banners and the
// articles. Each is read once per page load and shared - the footer and
// the home page both show articles.
const cache = new Map();

function load(path) {
  if (!cache.has(path)) {
    const promise = api.get(path).catch((error) => {
      // A failure is not remembered: the next page to ask tries again.
      cache.delete(path);
      throw error;
    });
    cache.set(path, promise);
  }
  return cache.get(path);
}

// { items, loading, failed }
function useContent(path) {
  const [state, setState] = useState(() => {
    const items = peekPreloaded(path);
    return Array.isArray(items)
      ? { items, loading: false, failed: false }
      : { items: [], loading: true, failed: false };
  });
  useEffect(() => {
    let cancelled = false;
    load(path)
      .then((items) => {
        if (!cancelled) {
          setState((current) =>
            // What the server sent with the page: nothing to draw again.
            current.items === items
              ? current
              : { items: Array.isArray(items) ? items : [], loading: false, failed: false },
          );
        }
      })
      .catch(() => {
        if (!cancelled) setState({ items: [], loading: false, failed: true });
      });
    return () => {
      cancelled = true;
    };
  }, [path]);
  return state;
}

export const useBanners = () => useContent('/banners');
export const useArticles = () => useContent('/articles');

// A link set in the panel: a store path goes through the router, anything
// else opens in a new tab.
export const isInternalLink = (href) => typeof href === 'string' && /^\/(?![/\\])/.test(href);

// The hero's background behind a banner, by the name the panel picks.
export const BANNER_TINTS = {
  cream: 'linear-gradient(120deg, #f9f5ee 0%, #f2ebdd 55%, #e3d5bb 100%)',
  stone: 'linear-gradient(120deg, #fafaf9 0%, #f0efec 55%, #e4e2dd 100%)',
  wheat: 'linear-gradient(120deg, #f7f3ea 0%, #ece3cf 55%, #d9c59c 100%)',
  sand: 'linear-gradient(120deg, #fbf6ef 0%, #f3e6d3 55%, #e6cfae 100%)',
  mist: 'linear-gradient(120deg, #f6f8f9 0%, #e9eef1 55%, #d6dfe4 100%)',
};
