import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import ArticlesShelf from '../components/ArticlesShelf';
import {
  BallBearingIcon,
  RollerBearingIcon,
  TimingBeltIcon,
} from '../components/icons/CategoryIcons';
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Car,
  Cog,
  Disc3,
  Headphones,
  RotateCcw,
  CreditCard,
  Sparkles,
  Truck,
  Wrench,
  Package,
} from 'lucide-react';
import { api, buildQuery } from '../lib/api';
import { peekPreloaded } from '../lib/preloaded';
import { usePageTitle } from '../lib/usePageTitle';
import { useCatalog } from '../context/CatalogContext';
import { BANNER_TINTS, isInternalLink, useBanners } from '../lib/content';
import ProductCard from '../components/product/ProductCard';
import { ConnectionError, SkeletonCard } from '../components/ui/Primitives';
import {
  coverImage,
  returnWindowLabel,
} from '../lib/format';

// The hero's slides are set in the panel (Banners). These are what the
// shop opened with, shown only if the banners cannot be loaded at all.
// Artwork in `public/banners/` is served as-is at the same path. A slide
// with no picture borrows a best-seller's photo, and then a drawn shape,
// so the hero is never empty.
const FALLBACK_SLIDES = [
  {
    key: 'dayco',
    eyebrow: 'اصل ایتالیا',
    title: 'تسمه تایم دایکو',
    sub: 'برای پراید، پژو ۴۰۵، ۲۰۶، سمند و ال ۹۰ — با کیت بلبرینگ سفت‌کن.',
    cta: 'دیدن تسمه‌ها',
    to: '/products?search=دایکو',
    image: '/banners/dayco-timing-belt.webp',
    tint: BANNER_TINTS.cream,
  },
  {
    key: 'ibtico',
    eyebrow: 'ساخت تبریز',
    title: 'بلبرینگ چرخ IBTICO',
    sub: 'بلبرینگ و توپی چرخ با شماره فنی دقیق، ارسال سریع به سراسر ایران.',
    cta: 'دیدن بلبرینگ‌ها',
    to: '/products?search=چرخ',
    image: '/banners/ibtico-wheel-bearing.webp',
    tint: BANNER_TINTS.stone,
  },
  {
    key: 'hub',
    eyebrow: 'آماده‌ی نصب',
    title: 'توپی چرخ ABS',
    sub: 'توپی کامل با بلبرینگ و چرخ‌دنده‌ی ABS برای پژو ۴۰۵ و ۲۰۶.',
    cta: 'دیدن توپی‌ها',
    to: '/products?search=توپی',
    image: '/banners/wheel-hub-abs.webp',
    tint: BANNER_TINTS.wheat,
  },
];

const toSlide = (banner) => ({
  key: banner.id,
  eyebrow: banner.eyebrow,
  title: banner.title,
  sub: banner.subtitle,
  cta: banner.cta_label,
  to: banner.link,
  image: banner.image_url,
  tint: BANNER_TINTS[banner.tint] ?? BANNER_TINTS.cream,
});

// The slide's button: a store path through the router, an outside
// address in a new tab.
function SlideLink({ to, children }) {
  if (isInternalLink(to)) {
    return (
      <Link className="btn btn-primary btn-lg hero-cta" to={to}>
        {children}
      </Link>
    );
  }
  return (
    <a className="btn btn-primary btn-lg hero-cta" href={to} target="_blank" rel="noopener noreferrer">
      {children}
    </a>
  );
}

// The drawn icons carry more detail than the line icons beside them, so they
// are shown a little larger and with a heavier line to look the same weight.
const drawn = (Icon) => {
  const Tile = ({ size = 24, ...rest }) => (
    <Icon size={Math.round(size * 1.5)} strokeWidth={3.2} {...rest} />
  );
  return Tile;
};

// A tile's icon by its category; anything else takes one from the list.
const TILE_ICON_BY_SLUG = {
  'bearings-passenger': drawn(BallBearingIcon),
  'bearings-heavy': Truck,
  'bearings-industrial': drawn(RollerBearingIcon),
  'timing-belts': drawn(TimingBeltIcon),
  'by-car': Car,
};
const TILE_ICONS = [Wrench, Package, Disc3, Cog];

const trustBadges = (returnDays) =>
  [
    { icon: Truck, title: 'ارسال سریع', sub: 'به سراسر ایران' },
    { icon: CreditCard, title: 'پرداخت آنلاین', sub: 'درگاه بانکی زرین‌پال' },
    { icon: RotateCcw, title: returnWindowLabel(returnDays), sub: 'طبق شرایط مرجوعی' },
    { icon: Headphones, title: 'پشتیبانی آنلاین', sub: 'ثبت تیکت در حساب کاربری' },
  ].filter((item) => item.title);

function useProducts(query) {
  const key = useMemo(() => buildQuery(query), [query]);
  const [state, setState] = useState(() => {
    const preloaded = peekPreloaded(`/products${key}`);
    return { items: preloaded?.items ?? [], loading: !preloaded, failed: false };
  });

  useEffect(() => {
    let cancelled = false;
    if (!peekPreloaded(`/products${key}`)) {
      setState((current) => ({ ...current, loading: true }));
    }

    api
      .get(`/products${key}`)
      .then((data) => {
        if (cancelled) return;
        const items = data?.items ?? [];
        setState((current) =>
          // What the server sent with the page: nothing to draw again.
          current.items === items && !current.loading
            ? current
            : { items, loading: false, failed: false },
        );
      })
      .catch(() => {
        // A failed request is not an empty shop. Collapsing the two left the
        // page looking like a store with nothing in it whenever the API was
        // unreachable, with nothing on screen to explain why.
        if (!cancelled) setState({ items: [], loading: false, failed: true });
      });

    return () => {
      cancelled = true;
    };
  }, [key]);

  return state;
}

function Row({ title, icon, link, products, loading, failed }) {
  if (!loading && !failed && products.length === 0) return null;

  return (
    <section className="section">
      <div className="section-head">
        <h2 className="section-title">
          {icon}
          {title}
        </h2>
        <Link className="section-link" to={link}>
          مشاهده همه
          <ArrowLeft size={15} />
        </Link>
      </div>
      {failed && !loading ? (
        <ConnectionError />
      ) : (
        <div className="product-grid">
          {loading
            ? Array.from({ length: 5 }).map((_, index) => (
                <SkeletonCard key={index} />
              ))
            : products.map((product) => (
                <ProductCard key={product.id} product={product} />
              ))}
        </div>
      )}
    </section>
  );
}

const isPhone = () => window.matchMedia?.('(max-width: 760px)').matches ?? false;

// Counts from `first` to `count`, one step each time the browser has nothing more
// urgent to do. The rows of products are drawn this way: all at once,
// they kept a phone from answering a tap while the page was opening.
function useSteps(first, count) {
  const [step, setStep] = useState(first);
  useEffect(() => {
    if (step >= count) return undefined;
    const next = () => setStep(step + 1);
    // Safari has no requestIdleCallback.
    if (typeof requestIdleCallback !== 'function') {
      const timer = setTimeout(next, 60);
      return () => clearTimeout(timer);
    }
    const handle = requestIdleCallback(next, { timeout: 400 });
    return () => cancelIdleCallback(handle);
  }, [step, count]);
  return step;
}

export default function Home() {
  usePageTitle(null, { seoKey: 'home', canonical: '/' });
  const { categories, brands, shop } = useCatalog();
  const [slide, setSlide] = useState(0);
  // Image URLs that failed to load. Kept as state rather than hiding the
  // <img> in place: the banner file 404s before the product photos have
  // arrived, and a hidden element never came back once they did.
  const [broken, setBroken] = useState({});
  const touchStart = useRef(null);
  // On a phone the hero and the categories fill the screen; on anything wider
  // the first row shows too, so it is there from the start.
  const rowsDrawn = useSteps(isPhone() ? 0 : 1, 4);

  const bestSellers = useProducts({
    sortBy: 'best_selling',
    sortOrder: 'DESC',
    limit: 10,
  });
  const onSale = useProducts({ onSale: 'true', limit: 10 });
  const newest = useProducts({ sortBy: 'created_at', sortOrder: 'DESC', limit: 10 });

  const banners = useBanners();
  const SLIDES = useMemo(
    () => (banners.failed ? FALLBACK_SLIDES : banners.items.map(toSlide)),
    [banners.failed, banners.items],
  );
  const slideCount = SLIDES.length;

  useEffect(() => {
    if (slideCount < 2) return undefined;
    const timer = setInterval(() => {
      setSlide((current) => (current + 1) % slideCount);
    }, 6500);
    return () => clearInterval(timer);
  }, [slideCount]);

  // A banner turned off in the panel can leave the index past the end.
  useEffect(() => {
    if (slide >= slideCount && slideCount > 0) setSlide(0);
  }, [slide, slideCount]);

  // The slider borrows a real product photo when the shop has one, and
  // falls back to a drawn shape when it does not - an empty catalogue
  // should still look deliberate.
  const heroImages = useMemo(
    () => bestSellers.items.map((product) => coverImage(product, 800)).filter(Boolean),
    [bestSellers.items],
  );

  const tiles = categories.slice(0, 6);

  return (
    <div className="container page">
      {/* The slides change; what the page is does not. */}
      <h1 className="sr-only">ماراتون پارتز، فروشگاه اینترنتی تسمه تایم و بلبرینگ</h1>
      {banners.loading ? (
        <section className="hero hero-loading" aria-hidden="true" style={{ background: BANNER_TINTS.cream }} />
      ) : slideCount === 0 ? null : (
      <section
        className="hero"
        style={{ background: (SLIDES[slide] ?? SLIDES[0]).tint, transition: 'background 0.6s ease' }}
        onTouchStart={(event) => {
          touchStart.current = event.touches[0].clientX;
        }}
        onTouchEnd={(event) => {
          if (touchStart.current === null) return;
          const dx = event.changedTouches[0].clientX - touchStart.current;
          touchStart.current = null;
          if (Math.abs(dx) < 40) return;
          // Right-to-left page: dragging the slide to the right brings the
          // next one in, the way the arrows below are laid out.
          setSlide((current) =>
            dx > 0 ? (current + 1) % SLIDES.length : (current - 1 + SLIDES.length) % SLIDES.length,
          );
        }}
      >
        {SLIDES.map((item, index) => (
          <div className="hero-slide" key={item.key} data-active={index === slide} inert={index === slide ? undefined : ''}>
            <div>
              {item.eyebrow ? <div className="hero-eyebrow">{item.eyebrow}</div> : null}
              <h2 className="hero-title">{item.title}</h2>
              {item.sub ? <p className="hero-sub">{item.sub}</p> : null}
              {item.cta && item.to ? (
                <SlideLink to={item.to}>
                  {item.cta}
                  <ArrowLeft size={17} />
                </SlideLink>
              ) : null}
            </div>
            <div className="hero-art">
              <span className="glow" />
              {(() => {
                const src = [item.image, heroImages[index]].find(
                  (candidate) => candidate && !broken[candidate],
                );
                return src ? (
                  <img
                    key={src}
                    src={src}
                    alt=""
                    width="600"
                    height="450"
                    // The first slide is the page's largest picture.
                    fetchPriority={index === 0 ? 'high' : 'low'}
                    loading={index === 0 ? 'eager' : 'lazy'}
                    decoding="async"
                    onError={() => setBroken((current) => ({ ...current, [src]: true }))}
                  />
                ) : (
                  <span className="placeholder-art">
                    <Sparkles size={40} />
                  </span>
                );
              })()}
            </div>
          </div>
        ))}

        {slideCount > 1 ? (
        <>
        <div className="hero-dots">
          {SLIDES.map((item, index) => (
            <button
              key={item.key}
              className="hero-dot"
              data-active={index === slide}
              onClick={() => setSlide(index)}
              aria-label={`اسلاید ${index + 1}`}
            />
          ))}
        </div>

        <div className="hero-nav">
          <button
            onClick={() => setSlide((slide + 1) % SLIDES.length)}
            aria-label="بعدی"
          >
            <ChevronRight size={18} />
          </button>
          <button
            onClick={() => setSlide((slide - 1 + SLIDES.length) % SLIDES.length)}
            aria-label="قبلی"
          >
            <ChevronLeft size={18} />
          </button>
        </div>
        </>
        ) : null}
      </section>
      )}

      {tiles.length > 0 ? (
        <div className="tiles">
          {tiles.map((category, index) => {
            const Icon = TILE_ICON_BY_SLUG[category.slug] ?? TILE_ICONS[index % TILE_ICONS.length];
            return (
              <Link
                key={category.id}
                className="tile"
                to={`/products?categoryId=${category.id}`}
              >
                <span className="tile-icon">
                  <Icon size={24} />
                </span>
                <span className="tile-label">{category.title}</span>
              </Link>
            );
          })}
        </div>
      ) : null}

      <div className="trust">
        {trustBadges(shop.returnWindowDays).map((item) => (
          <div className="trust-item" key={item.title}>
            <item.icon size={26} />
            <div>
              <div className="trust-title">{item.title}</div>
              <div className="trust-sub">{item.sub}</div>
            </div>
          </div>
        ))}
      </div>

      {rowsDrawn >= 1 ? (
      <Row
        title="پرفروش‌ترین‌ها"
        link="/products?sortBy=best_selling"
        products={bestSellers.items}
        loading={bestSellers.loading}
          failed={bestSellers.failed}
      />
      ) : null}

      {rowsDrawn >= 2 ? (
      <Row
        title="پیشنهاد ویژه"
        link="/products?onSale=true"
        products={onSale.items}
        loading={onSale.loading}
          failed={onSale.failed}
      />
      ) : null}

      {rowsDrawn >= 3 ? (
      <Row
        title="جدیدترین‌ها"
        link="/products?sortBy=created_at"
        products={newest.items}
        loading={newest.loading}
          failed={newest.failed}
      />
      ) : null}

      {rowsDrawn >= 4 && brands.length > 0 ? (
        <section className="section">
          <div className="section-head">
            <h2 className="section-title">برندها</h2>
          </div>
          <div className="scroll-x">
            {brands.map((brand) => (
              <Link
                key={brand.id}
                to={`/products?brandId=${brand.id}`}
                className="card"
                style={{
                  padding: '14px 22px',
                  whiteSpace: 'nowrap',
                  fontWeight: 600,
                  fontSize: 14,
                }}
              >
                {brand.title}
              </Link>
            ))}
          </div>
        </section>
      ) : null}

      {rowsDrawn >= 4 ? <ArticlesShelf /> : null}
    </div>
  );
}
