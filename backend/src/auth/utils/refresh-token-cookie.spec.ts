import type { Request, Response } from 'express';
import type { ConfigService } from '@nestjs/config';
import {
  clearRefreshTokenCookie,
  readRefreshTokenCookie,
  setRefreshTokenCookie,
} from './refresh-token-cookie';

describe('the refresh-token cookie', () => {
  const previous = process.env.NODE_ENV;
  const config = { get: () => 30 } as unknown as ConfigService;
  const response = { cookie: jest.fn(), clearCookie: jest.fn() };

  beforeEach(() => jest.clearAllMocks());
  afterEach(() => {
    process.env.NODE_ENV = previous;
  });

  // A "__Host-" cookie is dropped by the browser unless every one of these
  // holds, deletion included.
  it('keeps the __Host- promises in production', () => {
    process.env.NODE_ENV = 'production';
    setRefreshTokenCookie(response as unknown as Response, 't', config);
    clearRefreshTokenCookie(response as unknown as Response);
    for (const [name, options] of [
      [response.cookie.mock.calls[0][0], response.cookie.mock.calls[0][2]],
      response.clearCookie.mock.calls[0],
    ] as Array<[string, Record<string, unknown>]>) {
      expect(name).toBe('__Host-refreshToken');
      expect(options).toMatchObject({
        secure: true,
        path: '/',
        httpOnly: true,
      });
      expect(options).not.toHaveProperty('domain');
    }
  });

  it('ignores a plain-named cookie planted by another subdomain', () => {
    process.env.NODE_ENV = 'production';
    const request = {
      cookies: { refreshToken: 'planted', '__Host-refreshToken': 'mine' },
    } as unknown as Request;
    expect(readRefreshTokenCookie(request)).toBe('mine');
  });
});
