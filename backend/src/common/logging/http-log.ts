// What a request leaves behind in the server log.
//
// The log is read by whoever runs the server, copied into chats when
// something breaks and kept for weeks, so it says what was asked, when and
// from where - and not who was searched for or anything that opens a door.
// Listed by what may stay, not by what must go: a header added later (the
// panel's X-Confirmation was one) is left out without anyone remembering to.

const LOGGED_HEADERS = [
  'host',
  'user-agent',
  'content-type',
  'content-length',
  'x-forwarded-for',
];

// Query values worth having in a log. The rest keep their name only: the
// panel searches customers by mobile number, and a payment callback carries
// the payment's Authority.
const LOGGED_QUERY = new Set([
  'page',
  'limit',
  'sortBy',
  'sortOrder',
  'status',
  'Status',
  'categoryId',
  'brandId',
  'productId',
  'from',
  'to',
]);

const HIDDEN = '[hidden]';

export function loggableUrl(url: string | undefined): string {
  const [path, query] = (url ?? '').split(/\?(.*)/s);
  if (!query) return path;
  const parts = query.split('&').map((part) => {
    const name = part.split('=')[0];
    return LOGGED_QUERY.has(name) ? part : `${name}=${HIDDEN}`;
  });
  return `${path}?${parts.join('&')}`;
}

interface LoggedRequest {
  id?: unknown;
  method?: string;
  url?: string;
  query?: unknown;
  headers?: Record<string, unknown>;
  remoteAddress?: string;
}

export const httpLogSerializers = {
  req: (request: LoggedRequest) => ({
    id: request.id,
    method: request.method,
    url: loggableUrl(request.url),
    headers: Object.fromEntries(
      LOGGED_HEADERS.filter((name) => request.headers?.[name]).map((name) => [
        name,
        request.headers![name],
      ]),
    ),
    remoteAddress: request.remoteAddress,
  }),
};

// 0912***4567: enough to recognise a number you already have.
export const maskMobile = (mobile: string): string =>
  mobile.length > 7 ? `${mobile.slice(0, 4)}***${mobile.slice(-4)}` : '***';
