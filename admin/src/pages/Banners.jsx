import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Eye,
  EyeOff,
  ImageOff,
  Images,
  Pencil,
  Plus,
  Trash2,
} from 'lucide-react';
import { api, upload } from '../lib/api';
import { useToast } from '../context/ToastContext';
import { translateError } from '../lib/errorMessages';
import { useFieldErrors } from '../lib/useFieldErrors';
import { onStore } from '../lib/store';
import {
  Button,
  Confirm,
  ConnectionError,
  EmptyState,
  Field,
  Modal,
  TableSkeleton,
} from '../components/Primitives';

// The hero's background behind a slide; the storefront owns the gradients.
const TINTS = [
  ['cream', 'کرم', 'linear-gradient(120deg, #f9f5ee 0%, #f2ebdd 55%, #e3d5bb 100%)'],
  ['stone', 'سنگی', 'linear-gradient(120deg, #fafaf9 0%, #f0efec 55%, #e4e2dd 100%)'],
  ['wheat', 'گندمی', 'linear-gradient(120deg, #f7f3ea 0%, #ece3cf 55%, #d9c59c 100%)'],
  ['sand', 'شنی', 'linear-gradient(120deg, #fbf6ef 0%, #f3e6d3 55%, #e6cfae 100%)'],
  ['mist', 'مه‌آلود', 'linear-gradient(120deg, #f6f8f9 0%, #e9eef1 55%, #d6dfe4 100%)'],
];
const tintOf = (key) => TINTS.find(([value]) => value === key) ?? TINTS[0];

const EMPTY = {
  eyebrow: '',
  title: '',
  subtitle: '',
  cta_label: '',
  link: '',
  tint: 'cream',
  is_active: true,
};

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

// Contract 3-2-7: the slides of the home page's hero slider.
export default function Banners() {
  const toast = useToast();
  const fieldErrors = useFieldErrors();
  const [banners, setBanners] = useState([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(EMPTY);
  const [file, setFile] = useState(null);
  const [removing, setRemoving] = useState(null);
  const [saving, setSaving] = useState(false);
  const busyRef = useRef(false);
  // The picked file, shown in the preview before it is uploaded.
  const fileUrl = useMemo(() => (file ? URL.createObjectURL(file) : null), [file]);
  useEffect(() => () => fileUrl && URL.revokeObjectURL(fileUrl), [fileUrl]);

  const load = useCallback(() => {
    setLoading(true);
    setFailed(false);
    api
      .get('/banners/all', { auth: true })
      .then((data) => setBanners(data ?? []))
      .catch(() => {
        setBanners([]);
        setFailed(true);
      })
      .finally(() => setLoading(false));
  }, []);

  useEffect(load, [load]);

  const open = (banner) => {
    fieldErrors.clear();
    setFile(null);
    setEditing(banner ?? {});
    setForm(
      banner
        ? {
            eyebrow: banner.eyebrow ?? '',
            title: banner.title ?? '',
            subtitle: banner.subtitle ?? '',
            cta_label: banner.cta_label ?? '',
            link: banner.link ?? '',
            tint: banner.tint ?? 'cream',
            is_active: banner.is_active ?? true,
          }
        : EMPTY,
    );
  };

  const set = (key, value) => {
    fieldErrors.clearField(key);
    setForm((current) => ({ ...current, [key]: value }));
  };

  const save = async (event) => {
    event.preventDefault();
    if (busyRef.current) return;
    if (file && file.size > MAX_IMAGE_BYTES) {
      toast.error('حجم تصویر بیشتر از ۵ مگابایت است.');
      return;
    }
    busyRef.current = true;
    setSaving(true);
    try {
      const payload = { ...form, link: form.link.trim() };
      const saved = editing.id
        ? await api.patch(`/banners/${editing.id}`, payload, { auth: true })
        : await api.post('/banners', payload, { auth: true });
      if (file) {
        const body = new FormData();
        body.append('image', file);
        try {
          await upload(`/banners/${saved.id}/image`, body);
        } catch (error) {
          toast.error(`بنر ذخیره شد، ولی تصویر بارگذاری نشد: ${translateError(error)}`);
          setEditing(null);
          load();
          return;
        }
      }
      toast.success('بنر ذخیره شد');
      setEditing(null);
      load();
    } catch (error) {
      if (fieldErrors.capture(error, Object.keys(EMPTY))) {
        toast.error('چند مورد از فرم نیاز به اصلاح دارد.');
      } else {
        toast.error(translateError(error));
      }
    } finally {
      busyRef.current = false;
      setSaving(false);
    }
  };

  const patch = async (banner, changes, message) => {
    try {
      await api.patch(`/banners/${banner.id}`, changes, { auth: true });
      if (message) toast.success(message);
      load();
    } catch (error) {
      toast.error(translateError(error));
    }
  };

  // Up or down one place: the two slides swap their order numbers.
  const move = async (index, direction) => {
    const other = banners[index + direction];
    const banner = banners[index];
    if (!other) return;
    try {
      // Equal numbers (or none set) would not move anything; spread them out.
      const a = Number(banner.sort_order);
      const b = Number(other.sort_order);
      const [nextA, nextB] = a === b ? [b + direction, a] : [b, a];
      await api.patch(`/banners/${banner.id}`, { sort_order: nextA }, { auth: true });
      await api.patch(`/banners/${other.id}`, { sort_order: nextB }, { auth: true });
      load();
    } catch (error) {
      toast.error(translateError(error));
    }
  };

  const removeImage = async () => {
    try {
      await api.delete(`/banners/${editing.id}/image`, undefined, { auth: true });
      toast.success('تصویر بنر حذف شد');
      setEditing((current) => ({ ...current, image_url: null }));
      load();
    } catch (error) {
      toast.error(translateError(error));
    }
  };

  const remove = async () => {
    try {
      await api.delete(`/banners/${removing.id}`, undefined, { auth: true });
      toast.success('بنر حذف شد');
      setRemoving(null);
      load();
    } catch (error) {
      toast.error(translateError(error));
    }
  };

  const active = banners.filter((banner) => banner.is_active).length;

  return (
    <>
      <div className="toolbar">
        <span className="small muted">
          {banners.length.toLocaleString('fa-IR')} بنر، {active.toLocaleString('fa-IR')} فعال در اسلایدر
          صفحه اصلی
        </span>
        <Button style={{ marginInlineStart: 'auto' }} onClick={() => open(null)}>
          <Plus size={16} />
          بنر جدید
        </Button>
      </div>

      <section className="card">
        {loading ? (
          <TableSkeleton cols={5} />
        ) : failed ? (
          <ConnectionError onRetry={load} />
        ) : banners.length === 0 ? (
          <EmptyState
            icon={<Images size={26} />}
            title="بنری ثبت نشده است"
            description="بدون بنر فعال، اسلایدر صفحه اصلی نمایش داده نمی‌شود."
          />
        ) : (
          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr>
                  <th>ترتیب</th>
                  <th>بنر</th>
                  <th>لینک</th>
                  <th>وضعیت</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {banners.map((banner, index) => (
                  <tr key={banner.id}>
                    <td>
                      <div className="row" style={{ gap: 2 }}>
                        <button
                          className="icon-btn"
                          disabled={index === 0}
                          onClick={() => move(index, -1)}
                          aria-label="بالاتر"
                        >
                          <ArrowUp size={14} />
                        </button>
                        <button
                          className="icon-btn"
                          disabled={index === banners.length - 1}
                          onClick={() => move(index, 1)}
                          aria-label="پایین‌تر"
                        >
                          <ArrowDown size={14} />
                        </button>
                      </div>
                    </td>
                    <td>
                      <div className="row" style={{ gap: 10 }}>
                        <span
                          className="thumb"
                          style={{ width: 72, background: tintOf(banner.tint)[2] }}
                        >
                          {banner.image_url ? (
                            <img
                              src={onStore(banner.image_url)}
                              alt=""
                              style={{ objectFit: 'contain' }}
                            />
                          ) : (
                            <ImageOff size={16} color="var(--ink-300)" />
                          )}
                        </span>
                        <div className="stack" style={{ gap: 2 }}>
                          {banner.eyebrow ? (
                            <span className="tiny muted">{banner.eyebrow}</span>
                          ) : null}
                          <span className="strong small">{banner.title}</span>
                          {banner.subtitle ? (
                            <span className="tiny muted">{banner.subtitle}</span>
                          ) : null}
                        </div>
                      </div>
                    </td>
                    <td className="tiny muted">
                      {banner.link ? <bdi dir="ltr">{banner.link}</bdi> : '—'}
                    </td>
                    <td>
                      <span className={`badge badge-${banner.is_active ? 'success' : 'muted'}`}>
                        {banner.is_active ? 'فعال' : 'پنهان'}
                      </span>
                    </td>
                    <td>
                      <div className="cell-actions">
                        <button
                          className="icon-btn"
                          title={banner.is_active ? 'پنهان کردن' : 'نمایش'}
                          onClick={() =>
                            patch(
                              banner,
                              { is_active: !banner.is_active },
                              banner.is_active ? 'بنر پنهان شد' : 'بنر نمایش داده می‌شود',
                            )
                          }
                        >
                          {banner.is_active ? <EyeOff size={15} /> : <Eye size={15} />}
                        </button>
                        <button className="icon-btn" onClick={() => open(banner)} aria-label="ویرایش">
                          <Pencil size={15} />
                        </button>
                        <button
                          className="icon-btn danger"
                          onClick={() => setRemoving(banner)}
                          aria-label="حذف"
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {editing ? (
        <Modal title={editing.id ? 'ویرایش بنر' : 'بنر جدید'} onClose={() => setEditing(null)} wide>
          <form onSubmit={save} className="stack">
            <div
              className="banner-preview"
              style={{ background: tintOf(form.tint)[2] }}
              aria-hidden="true"
            >
              <div className="stack" style={{ gap: 4 }}>
                {form.eyebrow ? <span className="tiny strong banner-preview-eyebrow">{form.eyebrow}</span> : null}
                <span className="strong">{form.title || 'عنوان بنر'}</span>
                {form.subtitle ? <span className="tiny muted">{form.subtitle}</span> : null}
                {form.cta_label ? <span className="btn btn-sm" style={{ alignSelf: 'flex-start' }}>{form.cta_label}</span> : null}
              </div>
              {fileUrl ? (
                <img src={fileUrl} alt="" />
              ) : editing.image_url ? (
                <img src={onStore(editing.image_url)} alt="" />
              ) : null}
            </div>

            <div className="grid cols-2">
              <Field label="عنوان" error={fieldErrors.of('title')}>
                <input
                  className="input"
                  value={form.title}
                  maxLength={80}
                  onChange={(event) => set('title', event.target.value)}
                  required
                />
              </Field>
              <Field label="خط بالای عنوان" error={fieldErrors.of('eyebrow')} hint="مثلاً «اصل ایتالیا»؛ اختیاری">
                <input
                  className="input"
                  value={form.eyebrow}
                  maxLength={60}
                  onChange={(event) => set('eyebrow', event.target.value)}
                />
              </Field>
            </div>
            <Field label="توضیح کوتاه" error={fieldErrors.of('subtitle')}>
              <input
                className="input"
                value={form.subtitle}
                maxLength={200}
                onChange={(event) => set('subtitle', event.target.value)}
              />
            </Field>
            <div className="grid cols-2">
              <Field label="متن دکمه" error={fieldErrors.of('cta_label')} hint="خالی یعنی بدون دکمه">
                <input
                  className="input"
                  value={form.cta_label}
                  maxLength={40}
                  onChange={(event) => set('cta_label', event.target.value)}
                />
              </Field>
              <Field
                label="لینک دکمه"
                error={fieldErrors.of('link')}
                hint="مسیری در فروشگاه که با / شروع می‌شود (مثلاً صفحهٔ یک جستجو)، یا آدرس کامل با https"
              >
                <input
                  className="input"
                  dir="ltr"
                  value={form.link}
                  maxLength={300}
                  onChange={(event) => set('link', event.target.value)}
                />
              </Field>
            </div>
            <div className="grid cols-2">
              <Field label="رنگ پس‌زمینه" error={fieldErrors.of('tint')}>
                <select
                  className="select"
                  value={form.tint}
                  onChange={(event) => set('tint', event.target.value)}
                >
                  {TINTS.map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
              </Field>
              <Field
                label="تصویر"
                hint="JPG، PNG یا WebP تا ۵ مگابایت؛ بهتر است پس‌زمینهٔ شفاف یا روشن داشته باشد. بدون تصویر، عکس یکی از پرفروش‌ها نمایش داده می‌شود."
              >
                <input
                  className="input"
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/gif"
                  onChange={(event) => setFile(event.target.files?.[0] ?? null)}
                />
              </Field>
            </div>
            {editing.id && editing.image_url && !file ? (
              <Button type="button" variant="ghost" size="sm" onClick={removeImage} style={{ alignSelf: 'flex-start' }}>
                <ImageOff size={14} />
                حذف تصویر فعلی
              </Button>
            ) : null}
            <label className="checkbox">
              <input
                type="checkbox"
                checked={form.is_active}
                onChange={(event) => set('is_active', event.target.checked)}
              />
              در اسلایدر صفحه اصلی نمایش داده شود
            </label>
            <Button type="submit" loading={saving}>
              ذخیره
            </Button>
          </form>
        </Modal>
      ) : null}

      {removing ? (
        <Confirm
          title="حذف بنر"
          message={`«${removing.title}» حذف شود؟`}
          onConfirm={remove}
          onClose={() => setRemoving(null)}
        />
      ) : null}
    </>
  );
}
