// The single door to the API.
//
// Three things live here so no component has to think about them:
// the access token, the silent refresh when it expires, and turning an
// API error body into something with a `code` the UI can translate.
const BASE_URL = import.meta.env.VITE_API_URL || '/api';
const ACCESS_TOKEN_KEY = 'maratonparts.admin.accessToken';

// Storage can refuse to work at all (private browsing on older Safari,
// site data blocked). Read at import time without a guard, that threw and
// the whole shop rendered as a blank page; now the session simply does
// not outlive the tab.
function readStoredToken() {
  try {
    return localStorage.getItem(ACCESS_TOKEN_KEY);
  } catch {
    return null;
  }
}

let accessToken = readStoredToken() || null;
let refreshPromise = null;
const listeners = new Set();
const tokenListeners = new Set();

export function getAccessToken() {
  return accessToken;
}

// A few actions (making an admin, setting a password, moving wallet money)
// want proof that the admin is at the keyboard, not just their session. The
// API answers CONFIRMATION_REQUIRED; components/ConfirmIdentity.jsx asks for
// the code, and the request is sent again with what it earned. Kept in
// memory only, for the few minutes it lasts.
let confirmation = null;
let confirmationPromise = null;
let askForConfirmation = null;

export function onConfirmationNeeded(handler) {
  askForConfirmation = handler;
  return () => {
    if (askForConfirmation === handler) askForConfirmation = null;
  };
}

const liveConfirmation = () =>
  confirmation && confirmation.until > Date.now() ? confirmation.token : null;

async function confirmIdentity() {
  confirmation = null;
  confirmationPromise ??= Promise.resolve(askForConfirmation?.()).finally(() => {
    confirmationPromise = null;
  });
  const given = await confirmationPromise;
  if (!given) {
    throw new ApiError({
      status: 403,
      code: 'CONFIRMATION_CANCELLED',
      message: 'not confirmed',
    });
  }
  confirmation = {
    token: given.confirmationToken,
    // A little early, so it never runs out on the way.
    until: Date.now() + (given.expiresIn - 10) * 1000,
  };
}

export function setAccessToken(token) {
  if (!token) confirmation = null;
  accessToken = token ?? null;
  try {
    if (token) localStorage.setItem(ACCESS_TOKEN_KEY, token);
    else localStorage.removeItem(ACCESS_TOKEN_KEY);
  } catch {
    // See readStoredToken.
  }
}

// Every tab of the panel shares one session. When another tab signs out,
// or in as someone else, this one follows: a tab left open after "sign
// out" on a shared computer kept acting as that admin for up to fifteen
// minutes on the token it still held. (The event only fires in the *other*
// tabs.)
export function onTokenChange(listener) {
  tokenListeners.add(listener);
  return () => tokenListeners.delete(listener);
}

if (typeof window !== 'undefined') {
  window.addEventListener('storage', (event) => {
    // key is null when another tab cleared all of storage.
    if (event.key !== null && event.key !== ACCESS_TOKEN_KEY) return;
    accessToken = readStoredToken() || null;
    confirmation = null;
    tokenListeners.forEach((listener) => listener(accessToken));
  });
}

// Lets AuthContext hear about a session that ended underneath it - a
// refresh token that was revoked, or one that expired while the tab was
// closed.
export function onSessionLost(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function sessionLost() {
  setAccessToken(null);
  listeners.forEach((listener) => listener());
}

export class ApiError extends Error {
  constructor({ status, code, message, details, fieldErrors }) {
    super(message || 'API error');
    this.status = status;
    this.code = code || 'INTERNAL_ERROR';
    this.details = details;
    this.fieldErrors = fieldErrors;
  }
}

async function parse(response) {
  const text = await response.text();
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return { message: text };
  }
}

function toError(status, body) {
  const message = Array.isArray(body?.message) ? body.message[0] : body?.message;
  return new ApiError({
    status,
    code: body?.code,
    message,
    details: body?.details,
    // A failed DTO comes back with one sentence per field.
    fieldErrors: Array.isArray(body?.errors)
      ? body.errors
      : Array.isArray(body?.message)
        ? body.message
        : undefined,
  });
}

// The refresh token is an http-only cookie, so the browser sends it on
// its own - there is nothing for JavaScript to hold. Only one refresh
// runs at a time, no matter how many requests hit a 401 together.
async function refreshSession() {
  if (!refreshPromise) {
    refreshPromise = (async () => {
      try {
        const response = await fetch(`${BASE_URL}/auth/refresh`, {
          method: 'POST',
          credentials: 'include',
          headers: {
            'Content-Type': 'application/json',
            'X-Requested-With': 'XMLHttpRequest',
          },
        });
        if (!response.ok) throw new Error('refresh failed');
        const body = await parse(response);
        const token = body?.data?.accessToken;
        if (!token) throw new Error('refresh returned no token');
        setAccessToken(token);
        return token;
      } catch (error) {
        sessionLost();
        throw error;
      } finally {
        refreshPromise = null;
      }
    })();
  }
  return refreshPromise;
}

export async function request(
  path,
  { method = 'GET', body, auth = false, headers = {}, retry = true, confirm = true, signal } = {},
) {
  // Proves the call comes from this app and not from a page on another
  // site: a browser will not attach a custom header cross-origin without a
  // CORS preflight, which the API refuses. Refresh and logout, which carry
  // only the cookie, are rejected without it (CSRF protection).
  const requestHeaders = { 'X-Requested-With': 'XMLHttpRequest', ...headers };
  if (body !== undefined && !(body instanceof FormData)) {
    requestHeaders['Content-Type'] = 'application/json';
  }
  if (auth && accessToken) {
    requestHeaders.Authorization = `Bearer ${accessToken}`;
    const confirmed = liveConfirmation();
    if (confirmed) requestHeaders['X-Confirmation'] = confirmed;
  }

  let response;
  try {
    response = await fetch(`${BASE_URL}${path}`, {
      method,
      credentials: 'include',
      headers: requestHeaders,
      signal,
      body:
        body === undefined
          ? undefined
          : body instanceof FormData
            ? body
            : JSON.stringify(body),
    });
  } catch (error) {
    if (error?.name === 'AbortError') throw error;
    throw new ApiError({ status: 0, code: 'NETWORK_ERROR', message: String(error) });
  }

  const payload = await parse(response);

  // Only a rejected token is worth a refresh. A 401 about the request
  // itself - the current password typed wrong - used to rotate the session
  // for nothing, and sign the customer out whenever that refresh failed.
  const tokenRejected = !payload?.code || payload.code === 'UNAUTHORIZED';
  if (response.status === 401 && auth && retry && tokenRejected) {
    // The access token expired mid-session: refresh once and replay.
    try {
      await refreshSession();
      return request(path, { method, body, auth, headers, retry: false, confirm, signal });
    } catch {
      throw toError(401, payload);
    }
  }

  if (payload?.code === 'CONFIRMATION_REQUIRED' && auth && confirm) {
    await confirmIdentity();
    return request(path, { method, body, auth, headers, retry, confirm: false, signal });
  }

  if (!response.ok) {
    throw toError(response.status, payload);
  }

  return payload?.data !== undefined ? payload.data : payload;
}

// A file upload that reports how far it has got. fetch() cannot tell, and
// a 50 MB video on a slow line looked like a frozen page for a minute.
// onProgress(fraction) is called with 0..1. Same token handling as
// request(): one refresh and retry on a rejected token.
export function upload(path, formData, { onProgress, retry = true } = {}) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', `${BASE_URL}${path}`);
    xhr.withCredentials = true;
    if (accessToken) xhr.setRequestHeader('Authorization', `Bearer ${accessToken}`);
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress?.(event.loaded / event.total);
    };
    xhr.onerror = () =>
      reject(new ApiError({ status: 0, code: 'NETWORK_ERROR', message: 'upload failed' }));
    xhr.onload = async () => {
      let payload = null;
      try {
        payload = xhr.responseText ? JSON.parse(xhr.responseText) : null;
      } catch {
        payload = { message: xhr.responseText };
      }
      const tokenRejected = !payload?.code || payload.code === 'UNAUTHORIZED';
      if (xhr.status === 401 && retry && tokenRejected) {
        try {
          await refreshSession();
          resolve(await upload(path, formData, { onProgress, retry: false }));
        } catch (error) {
          reject(error instanceof ApiError ? error : toError(401, payload));
        }
        return;
      }
      if (xhr.status < 200 || xhr.status >= 300) {
        reject(toError(xhr.status, payload));
        return;
      }
      resolve(payload?.data !== undefined ? payload.data : payload);
    };
    xhr.send(formData);
  });
}

export const api = {
  get: (path, options) => request(path, { ...options, method: 'GET' }),
  post: (path, body, options) => request(path, { ...options, method: 'POST', body }),
  patch: (path, body, options) => request(path, { ...options, method: 'PATCH', body }),
  delete: (path, body, options) => request(path, { ...options, method: 'DELETE', body }),
  refreshSession,
};

// Checkout sends one of these per attempt: a retried request returns the
// order it already created instead of making a second one.
export function idempotencyKey() {
  return (
    globalThis.crypto?.randomUUID?.() ??
    `key-${Date.now()}-${Math.random().toString(36).slice(2)}`
  );
}

export function buildQuery(params) {
  const search = new URLSearchParams();
  Object.entries(params ?? {}).forEach(([key, value]) => {
    if (value === undefined || value === null || value === '') return;
    if (Array.isArray(value)) {
      if (value.length) search.set(key, value.join(','));
      return;
    }
    search.set(key, String(value));
  });
  const query = search.toString();
  return query ? `?${query}` : '';
}

/**
 * Normalises a list response into { items, total, totalPages }.
 *
 * Most list endpoints return a paginated envelope, but a few (/users,
 * /comments) hand back a bare array. Reading `data.items` from those gave
 * undefined, which rendered as "nothing found" - the users list and the
 * comment moderation screen were permanently empty even though the API was
 * answering with rows. Accepting either shape keeps those pages working
 * whichever envelope the endpoint uses.
 */
export function toPage(data, fallbackLimit = 20) {
  if (Array.isArray(data)) {
    return {
      items: data,
      total: data.length,
      totalPages: Math.max(1, Math.ceil(data.length / fallbackLimit)),
    };
  }
  return {
    items: data?.items ?? [],
    total: data?.total ?? 0,
    totalPages: data?.totalPages ?? 1,
  };
}
