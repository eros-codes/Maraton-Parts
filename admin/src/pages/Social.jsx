import { useCallback, useEffect, useState } from 'react';
import { Instagram, Send } from 'lucide-react';
import { api } from '../lib/api';
import { useToast } from '../context/ToastContext';
import { translateError } from '../lib/errorMessages';
import { useFieldErrors } from '../lib/useFieldErrors';
import { Button, ConnectionError, Field } from '../components/Primitives';

// The shop's Instagram and Telegram pages, linked from the site's footer.
// Empty takes a link off the site.
export default function Social() {
  const toast = useToast();
  const fieldErrors = useFieldErrors();
  const [form, setForm] = useState(null);
  const [failed, setFailed] = useState(false);
  const [saving, setSaving] = useState(false);

  const load = useCallback(() => {
    setFailed(false);
    api
      .get('/site-settings/social', { auth: true })
      .then((links) =>
        setForm({
          instagramUrl: links?.instagramUrl ?? '',
          telegramUrl: links?.telegramUrl ?? '',
        }),
      )
      .catch(() => setFailed(true));
  }, []);

  useEffect(load, [load]);

  const save = async (event) => {
    event.preventDefault();
    setSaving(true);
    fieldErrors.clear();
    try {
      const saved = await api.patch(
        '/site-settings/social',
        { instagramUrl: form.instagramUrl.trim(), telegramUrl: form.telegramUrl.trim() },
        { auth: true },
      );
      setForm({
        instagramUrl: saved?.instagramUrl ?? '',
        telegramUrl: saved?.telegramUrl ?? '',
      });
      toast.success('لینک‌ها ذخیره شد');
    } catch (error) {
      if (!fieldErrors.capture(error, ['instagramUrl', 'telegramUrl'])) {
        toast.error(translateError(error));
      }
    } finally {
      setSaving(false);
    }
  };

  if (failed) return <ConnectionError onRetry={load} />;
  if (!form) return null;

  const set = (key) => (event) => {
    fieldErrors.clearField(key);
    setForm((current) => ({ ...current, [key]: event.target.value }));
  };

  return (
    <form onSubmit={save} className="card card-pad stack" style={{ maxWidth: 560 }}>
      <p className="small muted" style={{ margin: 0, lineHeight: 2 }}>
        آیکون این صفحه‌ها در فوتر سایت نمایش داده می‌شود. خالی بگذارید تا آیکون آن حذف شود.
      </p>
      <Field
        label={
          <span className="row" style={{ gap: 6 }}>
            <Instagram size={15} />
            اینستاگرام
          </span>
        }
        error={fieldErrors.of('instagramUrl')}
        hint="مثلاً https://instagram.com/maratonparts"
      >
        <input
          className="input"
          dir="ltr"
          value={form.instagramUrl}
          maxLength={300}
          placeholder="https://instagram.com/…"
          onChange={set('instagramUrl')}
        />
      </Field>
      <Field
        label={
          <span className="row" style={{ gap: 6 }}>
            <Send size={15} />
            تلگرام
          </span>
        }
        error={fieldErrors.of('telegramUrl')}
        hint="مثلاً https://t.me/maratonparts"
      >
        <input
          className="input"
          dir="ltr"
          value={form.telegramUrl}
          maxLength={300}
          placeholder="https://t.me/…"
          onChange={set('telegramUrl')}
        />
      </Field>
      <Button type="submit" loading={saving} style={{ alignSelf: 'flex-start' }}>
        ذخیره
      </Button>
    </form>
  );
}
