import { useCallback, useEffect, useRef, useState } from 'react';
import { api, onConfirmationNeeded } from '../lib/api';
import { translateError } from '../lib/errorMessages';
import { Button, Field, Modal } from './Primitives';
import { CodeInput } from './TwoFactorSetup';

// "Is it really you?" - asked before the few actions that could hand the
// shop to someone else. Shown whenever the API wants it (lib/api.js), over
// whatever is open, so no page has to know which actions those are.
export default function ConfirmIdentity() {
  const [open, setOpen] = useState(false);
  // The app's code for an admin who has one, otherwise the password.
  const [byCode, setByCode] = useState(null);
  const [value, setValue] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const resolveRef = useRef(null);

  useEffect(
    () =>
      onConfirmationNeeded(
        () =>
          new Promise((resolve) => {
            resolveRef.current = resolve;
            setValue('');
            setError('');
            setByCode(null);
            setOpen(true);
            api
              .get('/auth/2fa', { auth: true })
              .then((status) => setByCode(!!status.enabled))
              .catch((failure) => {
                setError(translateError(failure));
                setByCode(false);
              });
          }),
      ),
    [],
  );

  const finish = useCallback((result) => {
    setOpen(false);
    setValue('');
    resolveRef.current?.(result);
    resolveRef.current = null;
  }, []);
  const cancel = useCallback(() => finish(null), [finish]);

  if (!open) return null;

  const submit = async (event) => {
    event.preventDefault();
    // The page's own form may be around this one in React's tree.
    event.stopPropagation();
    setBusy(true);
    setError('');
    try {
      finish(
        await api.post('/auth/confirm', byCode ? { code: value } : { password: value }, {
          auth: true,
        }),
      );
    } catch (failure) {
      setValue('');
      setError(translateError(failure));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal title="تأیید هویت" onClose={cancel}>
      <form className="stack" onSubmit={submit}>
        <p className="small muted" style={{ margin: 0, lineHeight: 2 }}>
          این کار حساس است. برای ادامه{' '}
          {byCode ? 'کد برنامهٔ احراز هویت' : 'رمز عبور خودتان'} را وارد کنید؛ تا ۵ دقیقه دوباره
          پرسیده نمی‌شود.
        </p>
        {byCode === null ? null : byCode ? (
          <Field label="کد ۶ رقمی" error={error}>
            <CodeInput value={value} onChange={setValue} />
          </Field>
        ) : (
          <Field label="رمز عبور شما" error={error}>
            <input
              className="input"
              type="password"
              autoComplete="current-password"
              autoFocus
              dir="ltr"
              value={value}
              onChange={(event) => setValue(event.target.value)}
              required
            />
          </Field>
        )}
        <Button
          type="submit"
          loading={busy}
          disabled={byCode === null || (byCode ? value.length !== 6 : !value)}
        >
          تأیید و ادامه
        </Button>
      </form>
    </Modal>
  );
}
