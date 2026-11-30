import { useCallback, useEffect, useState } from 'react';
import { ExternalLink } from 'lucide-react';
import { api } from '../lib/api';
import { useToast } from '../context/ToastContext';
import { translateError } from '../lib/errorMessages';
import { Button, ConnectionError } from '../components/Primitives';
import SeoFields, { STORE_HOST } from '../components/SeoFields';

// What each fixed storefront page shows in search results. Products have
// their own, in the product editor; category pages describe their category.
export default function Seo() {
  const toast = useToast();
  const [pages, setPages] = useState(null);
  const [drafts, setDrafts] = useState({});
  const [saving, setSaving] = useState(null);
  const [failed, setFailed] = useState(false);

  const load = useCallback(() => {
    setFailed(false);
    api
      .get('/seo/pages/all', { auth: true })
      .then((list) => {
        setPages(list ?? []);
        setDrafts(
          Object.fromEntries(
            (list ?? []).map((page) => [
              page.key,
              { title: page.title ?? '', description: page.description ?? '' },
            ]),
          ),
        );
      })
      .catch(() => setFailed(true));
  }, []);

  useEffect(load, [load]);

  const save = async (key) => {
    setSaving(key);
    try {
      const saved = await api.patch(`/seo/pages/${key}`, drafts[key], { auth: true });
      setPages((current) => current.map((page) => (page.key === key ? saved : page)));
      toast.success('ذخیره شد');
    } catch (error) {
      toast.error(translateError(error));
    } finally {
      setSaving(null);
    }
  };

  if (failed) return <ConnectionError onRetry={load} />;
  if (!pages) return null;

  return (
    <div className="stack" style={{ gap: 16, maxWidth: 760 }}>
      <p className="small muted" style={{ margin: 0 }}>
        عنوان و توضیحاتی که گوگل برای صفحه‌های ثابت فروشگاه نشان می‌دهد. سئوی هر کالا در ویرایش همان
        کالاست. نقشهٔ سایت (
        <a href={`https://${STORE_HOST}/sitemap.xml`} target="_blank" rel="noreferrer" dir="ltr">
          sitemap.xml
        </a>
        ) خودکار ساخته می‌شود و همهٔ کالاها و دسته‌بندی‌ها را دارد.
      </p>
      {pages.map((page) => {
        const draft = drafts[page.key] ?? { title: '', description: '' };
        const dirty =
          draft.title !== (page.title ?? '') || draft.description !== (page.description ?? '');
        return (
          <section key={page.key} className="card card-pad stack" style={{ gap: 12 }}>
            <div className="spread">
              <div className="strong">{page.label}</div>
              <a
                className="tiny muted row"
                style={{ gap: 4 }}
                href={`https://${STORE_HOST}${page.path}`}
                target="_blank"
                rel="noreferrer"
                dir="ltr"
              >
                {page.path}
                <ExternalLink size={12} />
              </a>
            </div>
            <SeoFields
              title={draft.title}
              description={draft.description}
              onChange={(values) => setDrafts((current) => ({ ...current, [page.key]: values }))}
              fallbackTitle={
                page.key === 'home'
                  ? 'ماراتون پارتز | تسمه تایم و بلبرینگ'
                  : `${page.label} | ماراتون پارتز`
              }
              url={`${STORE_HOST}${page.path === '/' ? '' : ` › ${page.path.slice(1)}`}`}
            />
            <div>
              <Button
                onClick={() => save(page.key)}
                loading={saving === page.key}
                disabled={!dirty}
              >
                ذخیره
              </Button>
            </div>
          </section>
        );
      })}
    </div>
  );
}
