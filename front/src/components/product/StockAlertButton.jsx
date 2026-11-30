import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Bell, BellOff } from 'lucide-react';
import { api } from '../../lib/api';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { translateError } from '../../lib/errorMessages';
import { Button } from '../ui/Primitives';

// "Tell me when it is back" on an out-of-stock product. The SMS goes to
// the number of the signed-in account, so a visitor is sent to sign in
// first and comes straight back here.
export default function StockAlertButton({ productId, size = 'lg', className, tabIndex }) {
  // `size` is a Button size ("lg") or empty for the default one.
  const { isAuthenticated, ready } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const [subscribed, setSubscribed] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!ready || !isAuthenticated) {
      setSubscribed(false);
      return undefined;
    }
    let cancelled = false;
    api
      .get(`/products/${productId}/stock-alert`, { auth: true })
      .then((data) => {
        if (!cancelled) setSubscribed(!!data?.subscribed);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [productId, ready, isAuthenticated]);

  const toggle = async () => {
    if (!isAuthenticated) {
      toast.toast('برای اطلاع‌رسانی پیامکی اول وارد شوید');
      navigate(`/login?next=${encodeURIComponent(location.pathname + location.search)}`);
      return;
    }
    setBusy(true);
    try {
      if (subscribed) {
        await api.delete(`/products/${productId}/stock-alert`, undefined, { auth: true });
        setSubscribed(false);
        toast.success('اطلاع‌رسانی این کالا لغو شد');
      } else {
        await api.post(`/products/${productId}/stock-alert`, undefined, { auth: true });
        setSubscribed(true);
        toast.success('موجود که شد، پیامک می‌زنیم');
      }
    } catch (error) {
      toast.error(translateError(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Button
      variant={subscribed ? 'ghost' : 'primary'}
      size={size}
      onClick={toggle}
      loading={busy}
      className={className}
      tabIndex={tabIndex}
      aria-pressed={subscribed}
    >
      {subscribed ? <BellOff size={18} /> : <Bell size={18} />}
      {subscribed ? 'منتظر موجود شدن هستید (لغو)' : 'موجود شد خبرم کن'}
    </Button>
  );
}
