import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ExternalLink,
  Eye,
  EyeOff,
  FileText,
  Link2,
  Pencil,
  Plus,
  Trash2,
} from 'lucide-react';
import { api, upload } from '../lib/api';
import { useToast } from '../context/ToastContext';
import { translateError } from '../lib/errorMessages';
import { useFieldErrors } from '../lib/useFieldErrors';
import { onStore } from '../lib/store';
import ProductPicker from '../components/ProductPicker';
import {
  Button,
  Confirm,
  ConnectionError,
  EmptyState,
  Field,
  Modal,
  TableSkeleton,
} from '../components/Primitives';

const EMPTY = {
  title: '',
  summary: '',
  kind: 'pdf',
  url: '',
  show_in_footer: true,
  is_active: true,
  categoryIds: [],
  products: [],
};

// The category tree as indented rows, for the "show under" list.
function flatten(nodes, depth = 0, out = []) {
  (nodes ?? []).forEach((node) => {
    out.push({ id: node.id, title: node.title, depth });
    flatten(node.children, depth + 1, out);
  });
  return out;
}

const MAX_PDF_BYTES = 15 * 1024 * 1024;

// Contract 3-2-8: the articles - an uploaded PDF or a link to a page
// elsewhere - shown in the home page's shelf and, when ticked, the footer.
export default function Articles() {
  const toast = useToast();
  const fieldErrors = useFieldErrors();
  const [articles, setArticles] = useState([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(EMPTY);
  const [file, setFile] = useState(null);
  const [progress, setProgress] = useState(null);
  const [removing, setRemoving] = useState(null);
  const [saving, setSaving] = useState(false);
  const [categories, setCategories] = useState([]);
  const busyRef = useRef(false);

  useEffect(() => {
    api
      .get('/categories/tree')
      .then((tree) => setCategories(flatten(tree)))
      .catch(() => setCategories([]));
  }, []);

  const load = useCallback(() => {
    setLoading(true);
    setFailed(false);
    api
      .get('/articles/all', { auth: true })
      .then((data) => setArticles(data ?? []))
      .catch(() => {
        setArticles([]);
        setFailed(true);
      })
      .finally(() => setLoading(false));
  }, []);

  useEffect(load, [load]);

  const open = (article) => {
    fieldErrors.clear();
    setFile(null);
    setProgress(null);
    setEditing(article ?? {});
    setForm(
      article
        ? {
            title: article.title ?? '',
            summary: article.summary ?? '',
            kind: article.kind ?? 'pdf',
            url: article.kind === 'link' ? (article.url ?? '') : '',
            show_in_footer: article.show_in_footer ?? true,
            is_active: article.is_active ?? true,
            categoryIds: (article.categories ?? []).map((category) => category.id),
            products: (article.products ?? []).map(({ id, title }) => ({ id, title })),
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
    const isPdf = form.kind === 'pdf';
    // A PDF article needs its file: a new one, or the one it already has.
    const hasFile = !!file || (editing.kind === 'pdf' && !!editing.url);
    if (isPdf && !hasFile) {
      toast.error('فایل PDF مقاله را انتخاب کنید.');
      return;
    }
    if (file && file.size > MAX_PDF_BYTES) {
      toast.error('حجم فایل بیشتر از ۱۵ مگابایت است.');
      return;
    }
    busyRef.current = true;
    setSaving(true);
    try {
      const payload = {
        title: form.title,
        summary: form.summary,
        kind: form.kind,
        show_in_footer: form.show_in_footer,
        is_active: form.is_active,
        categoryIds: form.categoryIds,
        productIds: form.products.map((product) => product.id),
        ...(isPdf ? {} : { url: form.url.trim() }),
      };
      const saved = editing.id
        ? await api.patch(`/articles/${editing.id}`, payload, { auth: true })
        : await api.post('/articles', payload, { auth: true });
      if (isPdf && file) {
        const body = new FormData();
        body.append('file', file);
        try {
          await upload(`/articles/${saved.id}/file`, body, { onProgress: setProgress });
        } catch (error) {
          toast.error(`مقاله ذخیره شد، ولی فایل بارگذاری نشد: ${translateError(error)}`);
          setEditing(null);
          load();
          return;
        }
      }
      toast.success('مقاله ذخیره شد');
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
      setProgress(null);
    }
  };

  const patch = async (article, changes, message) => {
    try {
      await api.patch(`/articles/${article.id}`, changes, { auth: true });
      if (message) toast.success(message);
      load();
    } catch (error) {
      toast.error(translateError(error));
    }
  };

  const move = async (index, direction) => {
    const other = articles[index + direction];
    const article = articles[index];
    if (!other) return;
    try {
      const a = Number(article.sort_order);
      const b = Number(other.sort_order);
      const [nextA, nextB] = a === b ? [b + direction, a] : [b, a];
      await api.patch(`/articles/${article.id}`, { sort_order: nextA }, { auth: true });
      await api.patch(`/articles/${other.id}`, { sort_order: nextB }, { auth: true });
      load();
    } catch (error) {
      toast.error(translateError(error));
    }
  };

  const remove = async () => {
    try {
      await api.delete(`/articles/${removing.id}`, undefined, { auth: true });
      toast.success('مقاله حذف شد');
      setRemoving(null);
      load();
    } catch (error) {
      toast.error(translateError(error));
    }
  };

  const inFooter = articles.filter((a) => a.is_active && a.show_in_footer && a.url).length;

  return (
    <>
      <div className="toolbar">
        <span className="small muted">
          {articles.length.toLocaleString('fa-IR')} مقاله، {inFooter.toLocaleString('fa-IR')} در فوتر
          {inFooter > 6 ? ' (فوتر فقط ۶ مورد اول را نشان می‌دهد)' : ''}
        </span>
        <Button style={{ marginInlineStart: 'auto' }} onClick={() => open(null)}>
          <Plus size={16} />
          مقاله جدید
        </Button>
      </div>

      <section className="card">
        {loading ? (
          <TableSkeleton cols={5} />
        ) : failed ? (
          <ConnectionError onRetry={load} />
        ) : articles.length === 0 ? (
          <EmptyState icon={<FileText size={26} />} title="مقاله‌ای ثبت نشده است" />
        ) : (
          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr>
                  <th>ترتیب</th>
                  <th>مقاله</th>
                  <th>نوع</th>
                  <th>نمایش</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {articles.map((article, index) => (
                  <tr key={article.id}>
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
                          disabled={index === articles.length - 1}
                          onClick={() => move(index, 1)}
                          aria-label="پایین‌تر"
                        >
                          <ArrowDown size={14} />
                        </button>
                      </div>
                    </td>
                    <td>
                      <div className="stack" style={{ gap: 2 }}>
                        <span className="strong small">{article.title}</span>
                        {article.summary ? (
                          <span className="tiny muted">{article.summary}</span>
                        ) : null}
                      </div>
                    </td>
                    <td>
                      <span className="badge badge-muted">
                        {article.kind === 'link' ? <Link2 size={12} /> : <FileText size={12} />}
                        {article.kind === 'link' ? 'لینک' : 'PDF'}
                      </span>
                      {!article.url ? (
                        <div className="tiny" style={{ color: 'var(--danger-600)', marginTop: 4 }}>
                          بدون فایل؛ نمایش داده نمی‌شود
                        </div>
                      ) : null}
                    </td>
                    <td>
                      <div className="row" style={{ gap: 4, flexWrap: 'wrap' }}>
                        <span className={`badge badge-${article.is_active ? 'success' : 'muted'}`}>
                          {article.is_active ? 'فعال' : 'پنهان'}
                        </span>
                        {article.show_in_footer ? <span className="badge">فوتر</span> : null}
                        {(article.categories?.length ?? 0) + (article.products?.length ?? 0) > 0 ? (
                          <span
                            className="badge badge-muted"
                            title={[
                              ...(article.categories ?? []).map((c) => `دسته: ${c.title}`),
                              ...(article.products ?? []).map((p) => `کالا: ${p.title}`),
                            ].join('\n')}
                          >
                            صفحهٔ کالا
                          </span>
                        ) : null}
                      </div>
                    </td>
                    <td>
                      <div className="cell-actions">
                        {article.url ? (
                          <a
                            className="icon-btn"
                            href={onStore(article.url)}
                            target="_blank"
                            rel="noopener noreferrer"
                            title="باز کردن"
                          >
                            <ExternalLink size={15} />
                          </a>
                        ) : null}
                        <button
                          className="icon-btn"
                          title={article.is_active ? 'پنهان کردن' : 'نمایش'}
                          onClick={() =>
                            patch(
                              article,
                              { is_active: !article.is_active },
                              article.is_active ? 'مقاله پنهان شد' : 'مقاله نمایش داده می‌شود',
                            )
                          }
                        >
                          {article.is_active ? <EyeOff size={15} /> : <Eye size={15} />}
                        </button>
                        <button className="icon-btn" onClick={() => open(article)} aria-label="ویرایش">
                          <Pencil size={15} />
                        </button>
                        <button
                          className="icon-btn danger"
                          onClick={() => setRemoving(article)}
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
        <Modal title={editing.id ? 'ویرایش مقاله' : 'مقاله جدید'} onClose={() => setEditing(null)}>
          <form onSubmit={save} className="stack">
            <Field label="عنوان" error={fieldErrors.of('title')}>
              <input
                className="input"
                value={form.title}
                maxLength={120}
                onChange={(event) => set('title', event.target.value)}
                required
              />
            </Field>
            <Field label="خلاصه" error={fieldErrors.of('summary')} hint="یکی دو خط زیر عنوان؛ اختیاری">
              <textarea
                className="textarea"
                rows={2}
                maxLength={250}
                value={form.summary}
                onChange={(event) => set('summary', event.target.value)}
              />
            </Field>

            <div className="row" style={{ gap: 6 }}>
              {[
                ['pdf', 'فایل PDF'],
                ['link', 'لینک به صفحهٔ دیگر'],
              ].map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  className={`btn btn-sm ${form.kind === value ? '' : 'btn-ghost'}`}
                  onClick={() => set('kind', value)}
                >
                  {label}
                </button>
              ))}
            </div>

            {form.kind === 'pdf' ? (
              <Field
                label={editing.kind === 'pdf' && editing.url ? 'جایگزینی فایل PDF' : 'فایل PDF'}
                hint={
                  editing.kind === 'pdf' && editing.url
                    ? 'خالی بگذارید تا همان فایل فعلی بماند. حداکثر ۱۵ مگابایت.'
                    : 'حداکثر ۱۵ مگابایت.'
                }
              >
                <input
                  className="input"
                  type="file"
                  accept="application/pdf,.pdf"
                  onChange={(event) => setFile(event.target.files?.[0] ?? null)}
                />
              </Field>
            ) : (
              <Field label="آدرس مقاله" error={fieldErrors.of('url')} hint="آدرس کامل، مثل https://blog.example.com/…">
                <input
                  className="input"
                  dir="ltr"
                  value={form.url}
                  maxLength={500}
                  onChange={(event) => set('url', event.target.value)}
                  required
                />
              </Field>
            )}
            {progress !== null ? (
              <div className="tiny muted">در حال بارگذاری… {Math.round(progress * 100).toLocaleString('fa-IR')}٪</div>
            ) : null}

            <fieldset className="article-links">
              <legend className="strong small">نمایش در صفحهٔ کالاها («مقالات مرتبط»)</legend>
              <Field
                label="زیر همهٔ کالاهای این دسته‌ها"
                hint="زیردسته‌ها هم حساب می‌شوند. برای انتخاب چندتایی Ctrl (یا ⌘) را نگه دارید."
              >
                <select
                  className="select"
                  multiple
                  style={{ minHeight: 120 }}
                  value={form.categoryIds.map(String)}
                  onChange={(event) =>
                    set(
                      'categoryIds',
                      [...event.target.selectedOptions].map((option) => Number(option.value)),
                    )
                  }
                >
                  {categories.map((category) => (
                    <option key={category.id} value={category.id}>
                      {'\u00A0\u00A0\u00A0'.repeat(category.depth)}
                      {category.title}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="و زیر این کالاها" hint="این‌ها در صفحهٔ کالا اول نمایش داده می‌شوند.">
                <ProductPicker value={form.products} onChange={(products) => set('products', products)} />
              </Field>
            </fieldset>

            <label className="checkbox">
              <input
                type="checkbox"
                checked={form.show_in_footer}
                onChange={(event) => set('show_in_footer', event.target.checked)}
              />
              لینکش در فوتر سایت هم بیاید
            </label>
            <label className="checkbox">
              <input
                type="checkbox"
                checked={form.is_active}
                onChange={(event) => set('is_active', event.target.checked)}
              />
              در فروشگاه نمایش داده شود
            </label>
            <Button type="submit" loading={saving}>
              ذخیره
            </Button>
          </form>
        </Modal>
      ) : null}

      {removing ? (
        <Confirm
          title="حذف مقاله"
          message={`«${removing.title}» حذف شود؟${removing.url?.includes('/uploads/') ? ' فایل آن هم پاک می‌شود.' : ''}`}
          onConfirm={remove}
          onClose={() => setRemoving(null)}
        />
      ) : null}
    </>
  );
}
