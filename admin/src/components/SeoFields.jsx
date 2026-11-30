import { Field } from './Primitives';

export const SEO_TITLE_MAX = 70;

// The store's address, only for the preview line: the panel's own host
// without its "admin." prefix (admin.shop.example.ir -> shop.example.ir).
export const STORE_HOST =
  typeof window === 'undefined'
    ? 'shop'
    : window.location.hostname.replace(/^admin\./, '') || 'shop';
export const SEO_DESCRIPTION_MAX = 170;

function Counter({ length, max, ideal }) {
  const tone =
    length > max ? 'var(--danger-600)' : length > ideal ? 'var(--warning-600, #b7791f)' : undefined;
  return (
    <span className="tiny" style={{ color: tone ?? 'var(--ink-400)' }}>
      {length.toLocaleString('fa-IR')} / {max.toLocaleString('fa-IR')}
    </span>
  );
}

// The search-result title and description of a page or product, with a
// preview of roughly how Google shows them. Empty fields fall back to
// `fallbackTitle` / `fallbackDescription`, which the preview shows greyed.
export default function SeoFields({
  title,
  description,
  onChange,
  fallbackTitle,
  fallbackDescription,
  url,
  errors = {},
}) {
  const shownTitle = title || fallbackTitle || '';
  const shownDescription = description || fallbackDescription || '';
  return (
    <div className="stack" style={{ gap: 10 }}>
      <Field
        label={
          <span className="spread" style={{ width: '100%' }}>
            <span>عنوان در نتایج جستجو</span>
            <Counter length={title.length} max={SEO_TITLE_MAX} ideal={60} />
          </span>
        }
        error={errors.title}
        hint="خالی بماند، از عنوان خود صفحه استفاده می‌شود. حدود ۶۰ کاراکتر کامل دیده می‌شود."
      >
        <input
          className="input"
          maxLength={SEO_TITLE_MAX}
          value={title}
          placeholder={fallbackTitle}
          onChange={(event) => onChange({ title: event.target.value, description })}
        />
      </Field>
      <Field
        label={
          <span className="spread" style={{ width: '100%' }}>
            <span>توضیحات در نتایج جستجو</span>
            <Counter length={description.length} max={SEO_DESCRIPTION_MAX} ideal={160} />
          </span>
        }
        error={errors.description}
        hint="یکی دو جمله که مشتری را به کلیک کردن ترغیب کند."
      >
        <textarea
          className="textarea"
          rows={3}
          maxLength={SEO_DESCRIPTION_MAX}
          value={description}
          placeholder={fallbackDescription}
          onChange={(event) => onChange({ title, description: event.target.value })}
        />
      </Field>

      <div
        className="seo-preview"
        style={{
          border: '1px solid var(--line)',
          borderRadius: 10,
          padding: '12px 14px',
          background: 'var(--surface-2)',
        }}
      >
        <div className="tiny muted" style={{ marginBottom: 6 }}>
          پیش‌نمایش در گوگل
        </div>
        <div dir="ltr" className="tiny" style={{ color: '#188038', textAlign: 'right' }}>
          {url}
        </div>
        <div
          style={{
            color: '#1a0dab',
            fontSize: 17,
            lineHeight: 1.4,
            opacity: title ? 1 : 0.6,
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
          }}
        >
          {shownTitle.length > 62 ? `${shownTitle.slice(0, 61)}…` : shownTitle}
        </div>
        <div className="small" style={{ color: '#4d5156', opacity: description ? 1 : 0.6 }}>
          {shownDescription.length > 160 ? `${shownDescription.slice(0, 159)}…` : shownDescription}
        </div>
      </div>
    </div>
  );
}
