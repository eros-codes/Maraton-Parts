import type { Request, Response } from 'express';
import { ConfigService } from '@nestjs/config';

const isProduction = () => process.env.NODE_ENV === 'production';

// "__Host-" is a promise the browser keeps: a cookie of that name can only
// have been set over HTTPS, by this very host, for the whole site. Without
// it, anything running on a sibling subdomain (blog.<domain>) could write a
// refreshToken cookie for the parent domain with a longer path, which the
// browser then sends first - and the customer was silently moved into the
// session of whoever planted it. Browsers refuse the prefix over plain
// HTTP, so development keeps the bare name.
export const refreshTokenCookieName = (): string =>
  isProduction() ? '__Host-refreshToken' : 'refreshToken';

export function readRefreshTokenCookie(request: Request): string | undefined {
  return (request.cookies as Record<string, string> | undefined)?.[
    refreshTokenCookieName()
  ];
}

// A cookie is only sent back when its path is a prefix of the request path.
// Scoping this one to '/auth' looked tidy, but it meant the browser withheld
// it from every deployment where the API is not mounted at the site root -
// a storefront proxying to '/api/auth/refresh' never sent it, so refresh
// always answered "no refresh token cookie" and the customer was silently
// signed out the moment their access token expired, mid-checkout included.
// '/' is the only path that holds for both layouts. The cookie stays
// httpOnly, so widening the path does not expose it to scripts.
const REFRESH_TOKEN_PATH = '/';

export function setRefreshTokenCookie(
  response: Response,
  token: string,
  configService: ConfigService,
): void {
  const days = Number(configService.get('REFRESH_TOKEN_EXPIRATION_DAYS') ?? 30);

  response.cookie(refreshTokenCookieName(), token, {
    httpOnly: true,
    secure: isProduction(),
    sameSite: 'lax',
    path: REFRESH_TOKEN_PATH,
    maxAge: days * 24 * 60 * 60 * 1000,
  });
}

export function clearRefreshTokenCookie(response: Response): void {
  // Must match how the cookie was written, or the browser keeps it - and a
  // "__Host-" one cannot even be deleted without "Secure".
  response.clearCookie(refreshTokenCookieName(), {
    httpOnly: true,
    secure: isProduction(),
    sameSite: 'lax',
    path: REFRESH_TOKEN_PATH,
  });
}
