import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  api,
  getAccessToken,
  mayHaveSession,
  onSessionLost,
  onTokenChange,
  setAccessToken,
} from '../lib/api';

const AuthContext = createContext(null);

// The access token is a JWT this shop issued, so its payload is the
// quickest way to know who is signed in - no extra round trip before
// the first paint. The profile is refreshed from the API right after.
function readToken(token) {
  if (!token) return null;
  try {
    const [, payload] = token.split('.');
    const decoded = JSON.parse(
      decodeURIComponent(
        atob(payload.replace(/-/g, '+').replace(/_/g, '/'))
          .split('')
          .map((char) => `%${`00${char.charCodeAt(0).toString(16)}`.slice(-2)}`)
          .join(''),
      ),
    );
    if (decoded.exp && decoded.exp * 1000 < Date.now()) return null;
    return {
      id: decoded.sub,
      mobile: decoded.mobile,
      display_name: decoded.display_name,
      role: decoded.role,
    };
  } catch {
    return null;
  }
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => readToken(getAccessToken()));
  const [ready, setReady] = useState(false);

  const loadProfile = useCallback(async (identity) => {
    if (!identity?.id) return;
    try {
      const profile = await api.get(`/users/${identity.id}`, { auth: true });
      setUser((current) => ({ ...current, ...profile }));
    } catch {
      // A profile that will not load is not a reason to sign someone
      // out; what the token says is enough to render the header.
    }
  }, []);

  useEffect(() => {
    let cancelled = false;

    (async () => {
      let identity = readToken(getAccessToken());
      if (!identity && mayHaveSession()) {
        // No usable token, but the refresh cookie may still be good -
        // this is what keeps someone signed in across a browser restart.
        try {
          const token = await api.refreshSession();
          identity = readToken(token);
        } catch {
          identity = null;
        }
      }
      if (cancelled) return;
      setUser(identity);
      setReady(true);
      if (identity) void loadProfile(identity);
    })();

    return () => {
      cancelled = true;
    };
  }, [loadProfile]);

  useEffect(() => onSessionLost(() => setUser(null)), []);

  // Another tab signed out, or in as someone else (see onTokenChange). A
  // refresh in another tab changes the token but not who it belongs to,
  // and is left alone.
  const userRef = useRef(user);
  userRef.current = user;
  useEffect(
    () =>
      onTokenChange((token) => {
        const identity = readToken(token);
        if (!identity) {
          setUser(null);
          return;
        }
        if (String(userRef.current?.id) === String(identity.id)) return;
        setUser(identity);
        void loadProfile(identity);
      }),
    [loadProfile],
  );

  const login = useCallback(
    async (mobile, password) => {
      const data = await api.post('/auth/login', { mobile, password });
      // An admin account with two-step sign-in: the code is entered in the
      // panel, which is where staff work anyway.
      if (data?.twoFactor) {
        const error = new Error('two-step sign-in');
        error.code = 'ADMIN_USE_PANEL';
        throw error;
      }
      setAccessToken(data.accessToken);
      const identity = readToken(data.accessToken);
      setUser(identity);
      void loadProfile(identity);
      return identity;
    },
    [loadProfile],
  );

  // Signing in with a code by SMS instead of the password.
  const requestLoginCode = useCallback(
    (mobile) => api.post('/auth/login-otp/request', { mobile }),
    [],
  );

  const loginWithCode = useCallback(
    async (mobile, code) => {
      const data = await api.post('/auth/login-otp', { mobile, code });
      if (data?.twoFactor) {
        const error = new Error('two-step sign-in');
        error.code = 'ADMIN_USE_PANEL';
        throw error;
      }
      setAccessToken(data.accessToken);
      const identity = readToken(data.accessToken);
      setUser(identity);
      void loadProfile(identity);
      return identity;
    },
    [loadProfile],
  );

  const register = useCallback(
    (payload) => api.post('/auth/register', payload),
    [],
  );

  const verifyOtp = useCallback(
    async (mobile, code) => {
      const data = await api.post('/auth/verify-otp', { mobile, code });
      setAccessToken(data.accessToken);
      const identity = readToken(data.accessToken);
      // The token carries only the id and role; the new account comes back
      // whole with it. Without merging it the header greeted a customer who
      // had just typed their name with "حساب من" until the next reload.
      setUser(identity ? { ...identity, ...data.user } : data.user);
      return identity;
    },
    [],
  );

  const logout = useCallback(async () => {
    try {
      await api.post('/auth/logout', undefined, { auth: true });
    } catch {
      // Already gone on the server: the local session still goes.
    }
    setAccessToken(null);
    setUser(null);
  }, []);

  const value = useMemo(
    () => ({
      user,
      ready,
      isAuthenticated: !!user,
      isAdmin: user?.role === 'admin',
      login,
      requestLoginCode,
      loginWithCode,
      register,
      verifyOtp,
      logout,
      forgotPassword: (mobile) => api.post('/auth/forgot-password', { mobile }),
      resetPassword: (payload) => api.post('/auth/reset-password', payload),
      changePassword: (payload) =>
        api.patch('/auth/password', payload, { auth: true }),
      refreshProfile: () => loadProfile(user),
    }),
    [user, ready, login, requestLoginCode, loginWithCode, register, verifyOtp, logout, loadProfile],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used inside AuthProvider');
  return context;
}
