import { useEffect, useRef } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ImageOff, Minus, Plus, ShoppingBag, Trash2 } from 'lucide-react';
import { useCart } from '../context/CartContext';
import { useAuth } from '../context/AuthContext';
import { Breadcrumb, Button, EmptyState } from '../components/ui/Primitives';
import { formatToman } from '../lib/format';
import { useInView } from '../lib/useInView';
import { usePageTitle } from '../lib/usePageTitle';

export default function Cart() {
  const { lines, goodsTotal, increase, decrease, remove, count, settled, refreshGuest } =
    useCart();
  const { isAuthenticated } = useAuth();
  const navigate = useNavigate();
  const ctaRef = useRef(null);
  usePageTitle('سبد خرید');

  // A guest's prices are a copy from when each line went in; opening the
  // basket is when they matter, so they are read again.
  useEffect(() => {
    if (settled && !isAuthenticated) void refreshGuest();
  }, [settled, isAuthenticated, refreshGuest]);
  const ctaVisible = useInView(ctaRef, [lines.length > 0]);
  const proceed = () => navigate(isAuthenticated ? '/checkout' : '/login?next=/checkout');
  const proceedLabel = isAuthenticated ? 'ادامه و تکمیل خرید' : 'ورود و تکمیل خرید';

  // A signed-in basket is still on its way from the server; "your cart is
  // empty" would be a lie for that half second.
  if (!settled && lines.length === 0) {
    return (
      <div className="container page">
        <div className="skeleton" style={{ height: 320, borderRadius: 16 }} />
      </div>
    );
  }

  if (lines.length === 0) {
    return (
      <div className="container page">
        <Breadcrumb items={[{ label: 'سبد خرید' }]} />
        <div className="card">
          <EmptyState
            icon={<ShoppingBag size={30} />}
            title="سبد خرید شما خالی است"
            description="از میان محصولات فروشگاه انتخاب کنید."
            action={
              <Link className="btn btn-primary" to="/products">
                شروع خرید
              </Link>
            }
          />
        </div>
      </div>
    );
  }

  return (
    <div className="container page">
      <Breadcrumb items={[{ label: 'سبد خرید' }]} />

      <div className="two-col">
        <div className="card card-pad">
          <div className="spread" style={{ marginBottom: 6 }}>
            <h1 style={{ fontSize: 18, fontWeight: 700 }}>
              سبد خرید ({count.toLocaleString('fa-IR')} کالا)
            </h1>
            {!isAuthenticated ? (
              <span className="tiny muted">
                این سبد در همین مرورگر ذخیره شده و هنگام ورود به حساب‌تان منتقل می‌شود
              </span>
            ) : null}
          </div>

          {lines.map((line) => (
            <div className="cart-line" key={line.productId}>
              <Link
                to={`/product/${line.slug ?? line.productId}`}
                className="cart-thumb"
              >
                {line.image ? (
                  <img src={line.image} alt={line.title} />
                ) : (
                  <ImageOff size={22} color="var(--ink-300)" />
                )}
              </Link>

              <div className="stack" style={{ gap: 6 }}>
                <Link
                  to={`/product/${line.slug ?? line.productId}`}
                  className="strong"
                  style={{ fontSize: 14.5 }}
                >
                  {line.title}
                </Link>
                <span className="small muted">
                  {formatToman(line.unitPrice)} × {line.quantity.toLocaleString('fa-IR')}
                  {line.wholesaleApplied ? (
                    <span className="badge badge-accent" style={{ marginInlineStart: 8 }}>
                      قیمت همکار
                    </span>
                  ) : null}
                </span>
                {line.wholesale && !line.wholesaleApplied && line.quantity < line.wholesale.minQty ? (
                  <span className="tiny muted">
                    قیمت همکار ({formatToman(line.wholesale.price)}) از{' '}
                    {line.wholesale.minQty.toLocaleString('fa-IR')} عدد به بالا
                  </span>
                ) : null}

                <div className="row" style={{ gap: 10, marginTop: 4 }}>
                  <div className="qty">
                    <button onClick={() => decrease(line)} aria-label="کاهش">
                      <Minus size={14} />
                    </button>
                    <span>{line.quantity.toLocaleString('fa-IR')}</span>
                    <button
                      onClick={() => increase(line)}
                      disabled={line.quantity >= line.stock}
                      aria-label="افزایش"
                    >
                      <Plus size={14} />
                    </button>
                  </div>
                  <button
                    className="btn btn-danger btn-sm"
                    onClick={() => remove(line)}
                  >
                    <Trash2 size={14} />
                    حذف
                  </button>
                </div>
              </div>

              <div className="strong" style={{ fontSize: 15, whiteSpace: 'nowrap' }}>
                {formatToman(line.unitPrice * line.quantity)}
              </div>
            </div>
          ))}
        </div>

        <div className="card card-pad summary">
          <h2 style={{ fontSize: 16, fontWeight: 700, marginBottom: 10 }}>
            خلاصه سفارش
          </h2>

          <div className="summary-row">
            <span className="muted">قیمت کالاها</span>
            <span>{formatToman(goodsTotal)}</span>
          </div>
          <div className="summary-row">
            <span className="muted">هزینه ارسال</span>
            <span className="small muted">در مرحله بعد محاسبه می‌شود</span>
          </div>
          <div className="summary-row">
            <span className="muted">مالیات بر ارزش افزوده</span>
            <span className="small muted">در مرحله بعد محاسبه می‌شود</span>
          </div>

          <div className="summary-row summary-total">
            <span>مبلغ قابل پرداخت</span>
            <span>{formatToman(goodsTotal)}</span>
          </div>

          <div ref={ctaRef}>
            <Button variant="primary" block size="lg" style={{ marginTop: 16 }} onClick={proceed}>
              {proceedLabel}
            </Button>
          </div>

          <p className="tiny muted" style={{ marginTop: 12, lineHeight: 1.9 }}>
            مبلغ نهایی پس از انتخاب آدرس و روش ارسال، همراه با مالیات محاسبه و
            نمایش داده می‌شود.
          </p>
        </div>
      </div>

      <div className="mobile-bar" data-hidden={ctaVisible} aria-hidden={ctaVisible}>
        <div className="mobile-bar-info">
          <span className="tiny muted">جمع سبد</span>
          <span className="strong nowrap">{formatToman(goodsTotal)}</span>
        </div>
        <Button variant="primary" onClick={proceed} tabIndex={ctaVisible ? -1 : 0}>
          {proceedLabel}
        </Button>
      </div>
    </div>
  );
}
