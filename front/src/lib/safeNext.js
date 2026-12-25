// Where to go after signing in, from the ?next= in the address - which anyone
// can write into a link. Resolved the way the browser would, so that nothing
// that only looks like a path on this shop ("//host", "/\\host", "/<tab>/host")
// gets through; whatever is not one leads to the account page.
export function safeNext(value) {
  if (typeof value !== 'string' || !value.startsWith('/')) return '/account';
  try {
    const url = new URL(value, window.location.origin);
    if (url.origin !== window.location.origin) return '/account';
    // "/.//host" resolves to the path "//host": on this origin, but not once
    // the router reads it as an address again.
    return `${url.pathname.replace(/^\/+/, '/')}${url.search}${url.hash}`;
  } catch {
    return '/account';
  }
}
