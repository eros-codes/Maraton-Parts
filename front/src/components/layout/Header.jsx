import { useEffect, useState } from 'react';
import { Link, useNavigate, useLocation, useSearchParams } from 'react-router-dom';
import {
  ChevronDown,
  Heart,
  LogIn,
  Menu,
  Search,
  ShoppingCart,
  User,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { Drawer } from '../ui/Primitives';
import { useCart } from '../../context/CartContext';
import { useCatalog } from '../../context/CatalogContext';
import { useWishlist } from '../../context/WishlistContext';
import { toPersianDigits } from '../../lib/format';

const QUICK_LINKS = [
  { label: 'پیشنهاد ویژه', to: '/products?onSale=true' },
  { label: 'پرفروش‌ها', to: '/products?sortBy=best_selling' },
  { label: 'جدیدترین‌ها', to: '/products?sortBy=created_at' },
];

export default function Header() {
  const navigate = useNavigate();
  const location = useLocation();
  const { categories } = useCatalog();
  const { count } = useCart();
  const { count: wishCount } = useWishlist();
  const { isAuthenticated, user } = useAuth();
  const [searchParams] = useSearchParams();
  const [term, setTerm] = useState('');
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    setMenuOpen(false);
  }, [location.pathname, location.search]);

  // The box shows what the listing is actually searching for: after a
  // reload it was empty, and after "clear filters" it still held the old
  // words.
  const activeSearch = location.pathname === '/products' ? (searchParams.get('search') ?? '') : '';
  useEffect(() => {
    setTerm(activeSearch);
  }, [activeSearch]);

  const submit = (event) => {
    event.preventDefault();
    const query = term.trim();
    navigate(query ? `/products?search=${encodeURIComponent(query)}` : '/products');
  };

  return (
    <header className="header">
      <div className="container header-top">
        <button
          className="icon-btn burger"
          onClick={() => setMenuOpen(true)}
          aria-label="منو"
        >
          <Menu size={20} />
        </button>

        <Link to="/" className="logo">
          <img className="logo-img" src="/logo-mark.svg" alt="" width="62" height="42" />
          <span className="logo-text">
            <span className="logo-mark">ماراتون پارتز</span>
            <span className="logo-tag">Maraton Parts</span>
          </span>
        </Link>

        <form className="search search-desktop" onSubmit={submit} role="search">
          <input
            value={term}
            onChange={(event) => setTerm(event.target.value)}
            placeholder="جستجوی تسمه، بلبرینگ و قطعات…"
            aria-label="جستجوی کالا"
          />
          <button type="submit" aria-label="جستجو">
            <Search size={17} />
          </button>
        </form>

        <div className="header-actions">
          <Link
            className="header-action"
            to={isAuthenticated ? '/account' : '/login'}
            aria-label={isAuthenticated ? (user?.display_name ?? 'حساب من') : 'ورود / ثبت‌نام'}
          >
            {isAuthenticated ? <User size={20} /> : <LogIn size={20} />}
            <span>{isAuthenticated ? (user?.display_name ?? 'حساب من') : 'ورود / ثبت‌نام'}</span>
          </Link>

          <Link
            className="header-action"
            to={isAuthenticated ? '/account/favorites' : '/favorites'}
            aria-label={wishCount > 0 ? `${toPersianDigits(wishCount)} علاقه‌مندی‌ها` : 'علاقه‌مندی‌ها'}
          >
            <Heart size={20} />
            {wishCount > 0 ? <span className="count">{toPersianDigits(wishCount)}</span> : null}
            <span>علاقه‌مندی‌ها</span>
          </Link>

          <Link className="header-action" to="/cart" aria-label={count > 0 ? `${toPersianDigits(count)} سبد خرید` : 'سبد خرید'}>
            <ShoppingCart size={20} />
            {count > 0 ? <span className="count">{toPersianDigits(count)}</span> : null}
            <span>سبد خرید</span>
          </Link>
        </div>
      </div>

      {/* On a phone the search box gets a row of its own - it is what most
          visitors reach for first, and it used to be hidden in the menu. */}
      <div className="container header-search">
        <form className="search" onSubmit={submit} role="search">
          <input
            type="search"
            enterKeyHint="search"
            value={term}
            onChange={(event) => setTerm(event.target.value)}
            placeholder="جستجو در ماراتون پارتز…"
            aria-label="جستجوی کالا"
          />
          <button type="submit" aria-label="جستجو">
            <Search size={17} />
          </button>
        </form>
      </div>

      <nav className="nav nav-desktop">
        <div className="container">
          <ul className="nav-list">
            <li className="nav-item">
              <Link className="nav-link is-primary" to="/products">
                <Menu size={16} />
                همه دسته‌بندی‌ها
                <ChevronDown size={14} />
              </Link>
              <div className="dropdown">
                {categories.length === 0 ? (
                  <span className="small muted" style={{ padding: 10, display: 'block' }}>
                    در حال بارگذاری…
                  </span>
                ) : (
                  categories.map((category) => (
                    <Link key={category.id} to={`/products?categoryId=${category.id}`}>
                      {category.title}
                    </Link>
                  ))
                )}
              </div>
            </li>

            {categories.slice(0, 5).map((category) => (
              <li key={category.id} className="nav-item">
                <Link
                  className="nav-link"
                  to={`/products?categoryId=${category.id}`}
                >
                  {category.title}
                  {category.children?.length ? <ChevronDown size={13} /> : null}
                </Link>
                {category.children?.length ? (
                  <div className="dropdown">
                    {category.children.map((child) => (
                      <Link key={child.id} to={`/products?categoryId=${child.id}`}>
                        {child.title}
                      </Link>
                    ))}
                  </div>
                ) : null}
              </li>
            ))}

            {QUICK_LINKS.map((link) => (
              <li key={link.to} className="nav-item">
                <Link className="nav-link" to={link.to}>
                  {link.label}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </nav>

      {menuOpen ? (
        <Drawer title="دسته‌بندی‌ها" onClose={() => setMenuOpen(false)}>
          <div className="stack" style={{ gap: 2 }}>
            {categories.map((category) => (
              <div key={category.id}>
                <Link
                  className="account-link strong"
                  to={`/products?categoryId=${category.id}`}
                >
                  {category.title}
                </Link>
                {(category.children ?? []).map((child) => (
                  <Link
                    key={child.id}
                    className="account-link"
                    style={{ paddingInlineStart: 28 }}
                    to={`/products?categoryId=${child.id}`}
                  >
                    {child.title}
                  </Link>
                ))}
              </div>
            ))}
            <div className="divider" />
            {QUICK_LINKS.map((link) => (
              <Link key={link.to} className="account-link" to={link.to}>
                {link.label}
              </Link>
            ))}
          </div>
        </Drawer>
      ) : null}
    </header>
  );
}
