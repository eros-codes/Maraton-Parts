import { Link } from 'react-router-dom';
import { Instagram, Send } from 'lucide-react';
import { useCatalog } from '../../context/CatalogContext';
import { useArticleList } from '../../lib/articles';

// The year in the copyright line, in the calendar the shop uses. It was
// written in as ۱۴۰۴.
const persianYear = () => {
  try {
    return new Intl.DateTimeFormat('fa-IR-u-ca-persian', { year: 'numeric' }).format(new Date());
  } catch {
    return '';
  }
};

const socialStyle = { background: 'rgba(255,255,255,.08)', border: 'none', color: '#fff' };

export default function Footer() {
  const { shop } = useCatalog();
  const business = shop?.business ?? {};
  const enamad = business.enamad;
  // Contract 3-1-10: the articles the panel flags for the footer.
  const articles = useArticleList()
    .filter((article) => article.show_in_footer)
    .slice(0, 6);

  return (
    <footer className="footer">
      <div className="container">
        <div className="footer-grid" data-columns={articles.length ? 5 : 4}>
          <div>
            <div className="logo" style={{ marginBottom: 18 }}>
              <img className="logo-img" src="/logo-mark.svg" alt="" width="62" height="42" />
              <span className="logo-text">
                <span className="logo-mark" style={{ color: '#fff' }}>
                  ماراتون پارتز
                </span>
                <span className="logo-tag" style={{ color: 'var(--wheat-500)' }}>
                  Maraton Parts
                </span>
              </span>
            </div>
            <p style={{ fontSize: 13, lineHeight: 2, color: '#bdb6a8' }}>
              فروشگاه اینترنتی ماراتون پارتز: تسمه تایم و بلبرینگ، با ارسال سریع به سراسر
              ایران.
            </p>
            {/* Shown only once the shop has an account to link to; the
                icons used to sit here as decoration that went nowhere. */}
            {business.instagramUrl || business.telegramUrl ? (
              <div className="row" style={{ gap: 10, marginTop: 16 }}>
                {business.instagramUrl ? (
                  <a
                    className="icon-btn"
                    style={socialStyle}
                    href={business.instagramUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label="اینستاگرام"
                  >
                    <Instagram size={17} />
                  </a>
                ) : null}
                {business.telegramUrl ? (
                  <a
                    className="icon-btn"
                    style={socialStyle}
                    href={business.telegramUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label="تلگرام"
                  >
                    <Send size={17} />
                  </a>
                ) : null}
              </div>
            ) : null}
          </div>

          <div>
            <h2 className="footer-title">خرید از ماراتون پارتز</h2>
            <Link to="/products">همه کالاها</Link>
            <Link to="/products?onSale=true">پیشنهادهای ویژه</Link>
            <Link to="/products?sortBy=best_selling">پرفروش‌ترین‌ها</Link>
            <Link to="/products?inStock=true">کالاهای موجود</Link>
          </div>

          <div>
            <h2 className="footer-title">خدمات مشتریان</h2>
            <Link to="/account/orders">پیگیری سفارش</Link>
            <Link to="/account/returns">مرجوعی‌های من</Link>
            <Link to="/account/tickets/new">ثبت تیکت پشتیبانی</Link>
            <Link to="/account/wallet">کیف پول</Link>
            <Link to="/account/addresses">آدرس‌های من</Link>
          </div>

          {articles.length ? (
            <div>
              <h2 className="footer-title">مقالات</h2>
              {articles.map((article) => (
                <a key={article.key} href={article.url} target="_blank" rel="noopener noreferrer">
                  {article.title}
                </a>
              ))}
            </div>
          ) : null}

          <div>
            <h2 className="footer-title">راهنما</h2>
            <Link to="/return-policy">شرایط مرجوعی</Link>
            <Link to="/terms">قوانین و مقررات</Link>
            <Link to="/privacy">حریم خصوصی</Link>
            <Link to="/contact">تماس با ما</Link>
            {enamad ? (
              <a
                referrerPolicy="origin"
                target="_blank"
                rel="noopener"
                href={`https://trustseal.enamad.ir/?id=${encodeURIComponent(enamad.id)}&Code=${encodeURIComponent(enamad.code)}`}
                style={{ marginTop: 10, display: 'inline-block' }}
              >
                <img
                  referrerPolicy="origin"
                  src={`https://trustseal.enamad.ir/logo.aspx?id=${encodeURIComponent(enamad.id)}&Code=${encodeURIComponent(enamad.code)}`}
                  alt="نماد اعتماد الکترونیکی"
                  style={{ cursor: 'pointer', height: 84, background: '#fff', borderRadius: 8 }}
                />
              </a>
            ) : null}
          </div>
        </div>
        
        {/* enamad */}
        <div className="footer-badges">
          <a
            referrerPolicy="origin"
            target="_blank"
            rel="noreferrer"
            href="https://trustseal.enamad.ir/?id=9495025&Code=eALXeq4ar2QY7PJWOoSlg4n2YsCEhyO5"
          >
            <img
              referrerPolicy="origin"
              src="https://trustseal.enamad.ir/logo.aspx?id=9495025&Code=eALXeq4ar2QY7PJWOoSlg4n2YsCEhyO5"
              alt="نماد اعتماد الکترونیکی"
              loading="lazy"
              decoding="async"
              style={{ cursor: "pointer" }}
              code="eALXeq4ar2QY7PJWOoSlg4n2YsCEhyO5"
            />
          </a>
        </div>

        <div className="footer-bottom">
          <span>
            © {persianYear()} {business.legalName ?? 'ماراتون پارتز'} — تمامی حقوق محفوظ است.
          </span>
          {/* Who built the site. */}
          <span className="footer-credit" dir="ltr">
            <span>made with</span>
            <span className="footer-credit-heart" aria-hidden="true">
              ♥
            </span>
            <span>by</span>
            <img
              className="footer-credit-logo"
              src="/studio-edex.png"
              alt="Studio Edex"
              width="87"
              height="48"
            />
          </span>

        </div>
      </div>
    </footer>
  );
}
