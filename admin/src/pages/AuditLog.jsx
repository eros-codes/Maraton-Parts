import { useCallback, useEffect, useState } from 'react';
import { ScrollText } from 'lucide-react';
import { api, buildQuery } from '../lib/api';
import { formatDateTime } from '../lib/format';
import {
  ConnectionError,
  EmptyState,
  Pagination,
  TableSkeleton,
} from '../components/Primitives';

const ACTIONS = {
  'order.status_changed': 'تغییر وضعیت سفارش',
  'order.refunded_late_payment': 'بازگشت وجه پرداخت دیرهنگام',
  'wallet.admin_charged': 'شارژ دستی کیف پول',
  'wallet.admin_withdrawn': 'برداشت دستی از کیف پول',
  'user.role_changed': 'تغییر نقش کاربر',
  'user.password_set': 'تعیین رمز کاربر توسط مدیر',
  'user.updated': 'ویرایش حساب کاربری توسط مدیر',
  'user.deleted': 'حذف حساب کاربری',
  'user.created': 'ساخت حساب کاربری',
  'product.pricing_changed': 'تغییر قیمت یا موجودی کالا',
  'discount_code.created': 'ساخت کد تخفیف',
  'discount_code.updated': 'ویرایش کد تخفیف',
  'discount_code.deleted': 'حذف کد تخفیف',
  'return.requested': 'ثبت درخواست مرجوعی',
  'return.approved': 'تأیید مرجوعی',
  'return.rejected': 'رد مرجوعی',
  'return.received': 'دریافت کالای مرجوعی',
  'return.refunded': 'بازپرداخت مرجوعی',
  // Suspicious activity, recorded by the API itself (entity "security").
  'security.login_locked': 'قفل ورود به‌خاطر رمز اشتباه',
  'security.refresh_token_reused': 'استفادهٔ دوباره از نشست (احتمال سرقت)',
  'security.otp_attempts_exceeded': 'کد پیامکی بیش از حد اشتباه',
  'security.admin_access_denied': 'تلاش غیرمجاز برای مسیر ادمین',
  'security.csrf_rejected': 'درخواست جعلی از سایت دیگر (CSRF)',
  'security.insecure_request_rejected': 'درخواست بدون HTTPS',
  'security.admin_password_changed': 'تغییر رمز حساب مدیر',
  'security.admin_granted': 'دادن دسترسی مدیر',
  'security.two_factor_enabled': 'فعال شدن ورود دومرحله‌ای',
  'security.two_factor_disabled': 'خاموش شدن ورود دومرحله‌ای',
  'security.two_factor_reset': 'ریست ورود دومرحله‌ای',
};

// Shown as its own entry in the filter: every security event at once.
const SECURITY_FILTER = 'type:security';

const FIELD_LABELS = {
  status: 'وضعیت',
  role: 'نقش',
  amount: 'مبلغ',
  balance_after: 'موجودی بعد',
  refunded_to_wallet: 'بازگشت به کیف پول',
  tracking_code: 'کد رهگیری',
  price: 'قیمت',
  sale_price: 'قیمت حراج',
  stock: 'موجودی',
  code: 'کد',
  note: 'توضیح',
  capacity: 'ظرفیت',
  off_percent: 'درصد تخفیف',
  off_amount: 'مبلغ تخفیف',
  key: 'شناسه',
  ip: 'آی‌پی',
  path: 'مسیر',
  route: 'مسیر',
  origin: 'مبدأ',
  reason: 'دلیل',
  purpose: 'نوع کد',
  lockedUntil: 'قفل تا',
  lockNumber: 'دفعهٔ قفل',
  by: 'توسط',
};

const show = (value) =>
  value === null || value === undefined
    ? '—'
    : typeof value === 'number'
      ? value.toLocaleString('fa-IR')
      : typeof value === 'object'
        ? JSON.stringify(value)
        : String(value);

// "status: paid → processing" rather than a line of raw JSON.
function Changes({ changes }) {
  if (!changes || typeof changes !== 'object') return '—';
  return (
    <div className="stack" style={{ gap: 2 }}>
      {Object.entries(changes).map(([key, value]) => (
        <div key={key}>
          <span className="strong">{FIELD_LABELS[key] ?? key}:</span>{' '}
          {value && typeof value === 'object' && ('from' in value || 'to' in value)
            ? `${show(value.from)} ← ${show(value.to)}`
            : show(value)}
        </div>
      ))}
    </div>
  );
}

export default function AuditLog() {
  const [result, setResult] = useState({ items: [], total: 0, totalPages: 1 });
  const [loading, setLoading] = useState(true);
  // A failed fetch is not "no events have ever been recorded".
  const [failed, setFailed] = useState(false);
  const [page, setPage] = useState(1);
  const [action, setAction] = useState('');

  const load = useCallback(() => {
    setLoading(true);
    setFailed(false);
    api
      .get(
        `/audit-logs${buildQuery({
          page,
          limit: 25,
          ...(action === SECURITY_FILTER
            ? { entityType: 'security' }
            : { action: action || undefined }),
        })}`,
        { auth: true },
      )
      .then((data) =>
        setResult({
          items: data?.items ?? [],
          total: data?.total ?? 0,
          totalPages: data?.totalPages ?? 1,
        }),
      )
            .catch(() => {
        setResult({ items: [], total: 0, totalPages: 1 });
        setFailed(true);
      })
      .finally(() => setLoading(false));
  }, [page, action]);

  useEffect(load, [load]);

  return (
    <>
      <div className="toolbar">
        <select
          className="select"
          style={{ width: 260 }}
          value={action}
          onChange={(event) => {
            setAction(event.target.value);
            setPage(1);
          }}
        >
          <option value="">همه فعالیت‌ها</option>
          <option value={SECURITY_FILTER}>همهٔ رویدادهای امنیتی</option>
          {Object.entries(ACTIONS).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
        <span className="small muted">
          {result.total.toLocaleString('fa-IR')} رویداد
        </span>
        <span className="tiny muted" style={{ marginInlineStart: 'auto' }}>
          این گزارش فقط خواندنی است و پاک نمی‌شود.
        </span>
      </div>

      <section className="card">
        {loading ? (
          <TableSkeleton cols={4} />
        ) : failed ? (
          <ConnectionError onRetry={load} />
        ) : result.items.length === 0 ? (
          <EmptyState icon={<ScrollText size={26} />} title="رویدادی ثبت نشده است" />
        ) : (
          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr>
                  <th>زمان</th>
                  <th>فعالیت</th>
                  <th>مورد</th>
                  <th>انجام‌دهنده</th>
                  <th>جزئیات</th>
                </tr>
              </thead>
              <tbody>
                {result.items.map((entry) => (
                  <tr key={entry.id}>
                    <td className="tiny muted">{formatDateTime(entry.created_at)}</td>
                    <td className="small strong">
                      {ACTIONS[entry.action] ?? entry.action}
                    </td>
                    <td className="tiny muted">
                      {entry.entity_type}
                      {entry.entity_id ? ` #${entry.entity_id}` : ''}
                    </td>
                    <td className="small">
                      {entry.actor?.display_name ?? entry.actor_label ?? 'سیستم'}
                    </td>
                    <td className="tiny muted" style={{ maxWidth: 320 }}>
                      <Changes changes={entry.changes} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <Pagination page={page} totalPages={result.totalPages} onChange={setPage} />
      </section>
    </>
  );
}
