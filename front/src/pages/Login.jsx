import { useState } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { translateError } from '../lib/errorMessages';
import { Button, Field } from '../components/ui/Primitives';
import { usePageTitle } from '../lib/usePageTitle';
import { RESEND_SECONDS, cooldownFrom, useCountdown } from '../lib/useCountdown';
import { digitsOnly } from '../lib/format';

// Where to go after signing in, from ?next=. Only a path on this site:
// "//evil.com" and "/\evil.com" both start with a slash, and browsers
// read either as another host - a sign-in link that lands the customer on
// a look-alike shop.
function safeNext(value) {
  return typeof value === 'string' && value.startsWith('/') && !value.startsWith('//') && !value.includes('\\')
    ? value
    : '/account';
}

export default function Login() {
  const { login, requestLoginCode, loginWithCode, ready, isAuthenticated } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [form, setForm] = useState({ mobile: '', password: '' });
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(false);
  // Two ways in: the password, or a one-time code by SMS.
  const [method, setMethod] = useState('password');
  // For the code: 'request' (type the number) then 'code' (type the code).
  const [codeStage, setCodeStage] = useState('request');
  const [code, setCode] = useState('');
  const [resending, setResending] = useState(false);
  const [resendIn, setResendIn] = useCountdown();
  usePageTitle('ورود');

  // Already signed in (a bookmarked login link, the back button after
  // signing in): go where the form would have sent them.
  if (ready && isAuthenticated && !loading) {
    return <Navigate to={safeNext(params.get('next'))} replace />;
  }

  const submit = async (event) => {
    event.preventDefault();
    setLoading(true);
    setError(null);
    try {
      await login(form.mobile.trim(), form.password);
      toast.success('خوش آمدید');
      navigate(safeNext(params.get('next')), { replace: true });
    } catch (apiError) {
      setError(translateError(apiError));
    } finally {
      setLoading(false);
    }
  };

  const switchMethod = (next) => {
    setMethod(next);
    setError(null);
    setCodeStage('request');
    setCode('');
  };

  // The API answers the same whether or not the number has an account, so
  // the message does too.
  const sendCode = async (event) => {
    event?.preventDefault();
    const resend = codeStage === 'code';
    if (resend) setResending(true);
    else setLoading(true);
    setError(null);
    try {
      await requestLoginCode(form.mobile.trim());
      setCodeStage('code');
      setCode('');
      setResendIn(RESEND_SECONDS);
      toast.success('اگر این شماره حساب داشته باشد، کد ورود پیامک شد');
    } catch (apiError) {
      setResendIn(cooldownFrom(apiError));
      setError(translateError(apiError));
    } finally {
      setLoading(false);
      setResending(false);
    }
  };

  const submitCode = async (event) => {
    event.preventDefault();
    setLoading(true);
    setError(null);
    try {
      await loginWithCode(form.mobile.trim(), code);
      toast.success('خوش آمدید');
      navigate(safeNext(params.get('next')), { replace: true });
    } catch (apiError) {
      setCode('');
      setError(translateError(apiError));
    } finally {
      setLoading(false);
    }
  };

  const mobileField = (fieldError) => (
    <Field label="شماره موبایل" id="mobile" error={fieldError}>
      <input
        id="mobile"
        className="input"
        inputMode="numeric"
        placeholder="09123456789"
        value={form.mobile}
        onChange={(event) => setForm((current) => ({ ...current, mobile: event.target.value }))}
        required
      />
    </Field>
  );

  return (
    <div className="container auth-wrap">
      <div className="auth-card">
        <h1 className="auth-title">ورود به حساب کاربری</h1>
        <p className="auth-sub">برای تکمیل خرید و پیگیری سفارش‌ها وارد شوید.</p>

        <div className="tabs auth-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            className="tab"
            data-active={method === 'password'}
            aria-selected={method === 'password'}
            onClick={() => switchMethod('password')}
          >
            با رمز عبور
          </button>
          <button
            type="button"
            role="tab"
            className="tab"
            data-active={method === 'code'}
            aria-selected={method === 'code'}
            onClick={() => switchMethod('code')}
          >
            با کد پیامکی
          </button>
        </div>

        {method === 'code' ? (
          codeStage === 'request' ? (
            <form onSubmit={sendCode} className="stack">
              {mobileField(error)}
              <Button type="submit" variant="primary" block loading={loading}>
                ارسال کد ورود
              </Button>
            </form>
          ) : (
            <form onSubmit={submitCode} className="stack">
              <p className="small muted" style={{ margin: 0 }}>
                کد ۶ رقمی پیامک‌شده به <bdi>{form.mobile.trim()}</bdi> را وارد کنید.{' '}
                <button
                  type="button"
                  className="link-button small"
                  onClick={() => {
                    setCodeStage('request');
                    setError(null);
                  }}
                >
                  تغییر شماره
                </button>
              </p>
              <Field label="کد ورود" id="login-code" error={error}>
                <input
                  id="login-code"
                  className="input"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  autoFocus
                  style={{ textAlign: 'center', fontSize: 20, letterSpacing: 6 }}
                  value={code}
                  onChange={(event) => setCode(digitsOnly(event.target.value).slice(0, 6))}
                  required
                />
              </Field>
              <Button
                type="submit"
                variant="primary"
                block
                loading={loading}
                disabled={code.length !== 6}
              >
                ورود
              </Button>
              <Button
                type="button"
                variant="ghost"
                block
                loading={resending}
                disabled={resendIn > 0}
                onClick={sendCode}
              >
                {resendIn > 0
                  ? `ارسال دوباره کد تا ${resendIn.toLocaleString('fa-IR')} ثانیه دیگر`
                  : 'ارسال دوباره کد'}
              </Button>
            </form>
          )
        ) : (
        <form onSubmit={submit} className="stack">
          <Field label="شماره موبایل" id="mobile">
            <input
              id="mobile"
              className="input"
              inputMode="numeric"
              placeholder="09123456789"
              value={form.mobile}
              onChange={(event) =>
                setForm((current) => ({ ...current, mobile: event.target.value }))
              }
              required
            />
          </Field>

          <Field label="رمز عبور" id="password" error={error}>
            <input
              id="password"
              className="input"
              type="password"
              value={form.password}
              onChange={(event) =>
                setForm((current) => ({ ...current, password: event.target.value }))
              }
              required
            />
          </Field>

          <div className="spread">
            <Link className="small" style={{ color: 'var(--brand-600)' }} to="/forgot-password">
              رمز عبور را فراموش کرده‌اید؟
            </Link>
          </div>

          <Button type="submit" variant="primary" block loading={loading}>
            ورود
          </Button>
        </form>
        )}

        <p className="small muted" style={{ marginTop: 18, textAlign: 'center' }}>
          حساب ندارید؟{' '}
          <Link to="/register" style={{ color: 'var(--brand-600)', fontWeight: 600 }}>
            ثبت‌نام کنید
          </Link>
        </p>
      </div>
    </div>
  );
}
