import { useEffect, useState } from 'react';
import { BadgeCheck, Clock, Store } from 'lucide-react';
import { api } from '../../lib/api';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { translateError } from '../../lib/errorMessages';
import { Button, Field } from '../../components/ui/Primitives';
import { useFieldErrors } from '../../lib/useFieldErrors';
import { usePageTitle } from '../../lib/usePageTitle';

const formatDate = (value) => {
  if (!value) return '';
  try {
    return new Intl.DateTimeFormat('fa-IR', { dateStyle: 'medium' }).format(new Date(value));
  } catch {
    return '';
  }
};

// Partners (repair shops, parts stores) buy at wholesale prices. The
// customer asks here; the shop approves in its panel.
export default function Partner() {
  const { user, refreshProfile } = useAuth();
  const toast = useToast();
  const fieldErrors = useFieldErrors();
  const [form, setForm] = useState({ businessName: '', note: '' });
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(false);
  usePageTitle('همکاری و خرید عمده');

  // The decision may have been made since the profile was loaded.
  useEffect(() => {
    void refreshProfile();
    // Once, on opening the page.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const status = user?.partner_status ?? 'none';

  const submit = async (event) => {
    event.preventDefault();
    setLoading(true);
    setError(null);
    fieldErrors.clear();
    try {
      await api.post(
        '/users/me/partner-request',
        { businessName: form.businessName, note: form.note || undefined },
        { auth: true },
      );
      toast.success('درخواست همکاری ثبت شد');
      await refreshProfile();
    } catch (apiError) {
      if (!fieldErrors.capture(apiError, ['businessName', 'note'])) setError(translateError(apiError));
    } finally {
      setLoading(false);
    }
  };

  if (status === 'approved') {
    return (
      <div className="card card-pad stack" style={{ maxWidth: 560 }}>
        <div className="row" style={{ gap: 10 }}>
          <BadgeCheck size={22} color="var(--success-600)" />
          <h1 style={{ fontSize: 17, fontWeight: 700 }}>حساب شما همکار است</h1>
        </div>
        <p className="small" style={{ lineHeight: 2 }}>
          {user?.partner_business_name ? `${user.partner_business_name} — ` : ''}
          در صفحه‌ی هر کالایی که قیمت عمده دارد، قیمت همکار و حداقل تعداد آن را می‌بینید. وقتی
          تعداد کالا در سبد به این حداقل برسد، قیمت همکار خودبه‌خود حساب می‌شود.
        </p>
      </div>
    );
  }

  if (status === 'pending') {
    return (
      <div className="card card-pad stack" style={{ maxWidth: 560 }}>
        <div className="row" style={{ gap: 10 }}>
          <Clock size={22} color="var(--warning-600)" />
          <h1 style={{ fontSize: 17, fontWeight: 700 }}>درخواست شما در حال بررسی است</h1>
        </div>
        <p className="small" style={{ lineHeight: 2 }}>
          درخواست همکاری برای «{user?.partner_business_name}»
          {user?.partner_requested_at ? ` در ${formatDate(user.partner_requested_at)}` : ''} ثبت
          شد. پس از تأیید، قیمت‌های عمده در فروشگاه برایتان نمایش داده می‌شود.
        </p>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="card card-pad stack" style={{ maxWidth: 560 }}>
      <div className="row" style={{ gap: 10 }}>
        <Store size={22} color="var(--brand-700)" />
        <h1 style={{ fontSize: 17, fontWeight: 700 }}>درخواست همکاری و خرید عمده</h1>
      </div>
      <p className="small muted" style={{ lineHeight: 2 }}>
        تعمیرگاه‌ها و فروشگاه‌های قطعه پس از تأیید، کالاها را با قیمت همکار (عمده) می‌خرند.
      </p>

      {status === 'rejected' ? (
        <div
          className="small"
          style={{
            lineHeight: 2,
            padding: '10px 14px',
            borderRadius: 10,
            background: 'var(--warning-50)',
            color: 'var(--warning-600)',
          }}
        >
          درخواست قبلی شما تأیید نشد
          {user?.partner_review_note ? `: ${user.partner_review_note}` : '.'} می‌توانید دوباره
          درخواست بدهید.
        </div>
      ) : null}

      <Field label="نام تعمیرگاه یا فروشگاه" error={fieldErrors.of('businessName')}>
        <input
          className="input"
          value={form.businessName}
          maxLength={120}
          onChange={(event) =>
            setForm((current) => ({ ...current, businessName: event.target.value }))
          }
          required
        />
      </Field>

      <Field
        label="توضیحات (اختیاری)"
        error={fieldErrors.of('note') ?? error}
        hint="شهر، نوع کار، حدود خرید ماهانه یا هر چیزی که به بررسی کمک کند"
      >
        <textarea
          className="input"
          rows={4}
          maxLength={500}
          value={form.note}
          onChange={(event) => setForm((current) => ({ ...current, note: event.target.value }))}
        />
      </Field>

      <Button type="submit" variant="primary" loading={loading}>
        ثبت درخواست همکاری
      </Button>
    </form>
  );
}
