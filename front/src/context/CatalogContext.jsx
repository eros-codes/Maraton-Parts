import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { api } from '../lib/api';
import { peekPreloaded } from '../lib/preloaded';

const CatalogContext = createContext(null);

const listOf = (value) => (Array.isArray(value) ? value : (value?.items ?? []));

// The category tree and the brands change rarely but are needed by the
// header, the filter panel and the product page. They
// are fetched once per visit and shared from here, so moving between
// pages costs no requests.
export function CatalogProvider({ children }) {
  const [categories, setCategories] = useState(() => listOf(peekPreloaded('/categories/tree')));
  const [brands, setBrands] = useState(() => listOf(peekPreloaded('/brands')));
  // The shop's stated policies, from the API that enforces them (see
  // returnWindowLabel). null until it has answered.
  const [shop, setShop] = useState(
    () => peekPreloaded('/shop/info') ?? { returnWindowDays: null },
  );
  const [loading, setLoading] = useState(() => !peekPreloaded('/categories/tree'));

  const load = useCallback(async () => {
    if (!peekPreloaded('/categories/tree')) setLoading(true);
    const results = await Promise.allSettled([
      api.get('/categories/tree'),
      api.get('/brands'),
      api.get('/shop/info'),
    ]);
    const [tree, brandList, shopInfo] = results;
    if (shopInfo.status === 'fulfilled' && shopInfo.value) {
      setShop(shopInfo.value);
    }

    if (tree.status === 'fulfilled') {
      setCategories(listOf(tree.value));
    }
    if (brandList.status === 'fulfilled') {
      setBrands(listOf(brandList.value));
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  // A flat lookup, so a page with a category id can show its name
  // without walking the tree.
  const categoryById = useMemo(() => {
    const map = new Map();
    const walk = (nodes) => {
      (nodes ?? []).forEach((node) => {
        map.set(node.id, node);
        walk(node.children);
      });
    };
    walk(categories);
    return map;
  }, [categories]);

  const value = useMemo(
    () => ({ categories, categoryById, brands, shop, loading, reload: load }),
    [categories, categoryById, brands, shop, loading, load],
  );

  return (
    <CatalogContext.Provider value={value}>{children}</CatalogContext.Provider>
  );
}

export function useCatalog() {
  const context = useContext(CatalogContext);
  if (!context) throw new Error('useCatalog must be used inside CatalogProvider');
  return context;
}
