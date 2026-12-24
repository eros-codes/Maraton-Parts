import {
  CanActivate,
  ExecutionContext,
  Global,
  HttpStatus,
  Injectable,
  Module,
  SetMetadata,
  UseGuards,
  applyDecorators,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import type { Request } from 'express';
import { AppError } from '../errors/app-error';
import { ErrorCodes } from '../errors/error-codes';

// Being signed in is not enough for the few things that hand the shop over:
// making an admin, setting someone's password, moving wallet money. An
// access token lives in the browser, so a script on the page or a laptop
// left open has it - and with it alone one could make a second admin and
// keep the shop for good.
//
// Those routes also want a confirmation: a code from the authenticator app
// (or the password, for an admin without one) given to POST /auth/confirm
// in the last few minutes, which answers with the token this header carries.
export const CONFIRMATION_HEADER = 'x-confirmation';
export const CONFIRMATION_MINUTES = 5;

interface ConfirmationPayload {
  sub: number;
  purpose: 'admin-confirmation';
}

type Signed = Request & { user?: { userId?: number } };

@Injectable()
export class AdminConfirmation {
  // Not the app's own JwtService: this one has no default key to fall back on.
  private readonly jwt = new JwtService({});

  constructor(private readonly config: ConfigService) {}

  // A key of its own, so neither an access token nor a sign-in challenge can
  // ever pass for a confirmation, nor the other way round.
  private secret(): string {
    return `${this.config.getOrThrow<string>('JWT_SECRET_KEY')}:admin-confirmation`;
  }

  issue(userId: number): { confirmationToken: string; expiresIn: number } {
    const payload: ConfirmationPayload = {
      sub: userId,
      purpose: 'admin-confirmation',
    };
    return {
      confirmationToken: this.jwt.sign(payload, {
        secret: this.secret(),
        expiresIn: `${CONFIRMATION_MINUTES}m`,
        algorithm: 'HS256',
      }),
      expiresIn: CONFIRMATION_MINUTES * 60,
    };
  }

  // Throws unless the request carries a live confirmation by the very
  // person who is signed in.
  assert(request: Signed): void {
    const token = request.headers[CONFIRMATION_HEADER];
    if (typeof token === 'string' && token && request.user?.userId) {
      try {
        const payload = this.jwt.verify<ConfirmationPayload>(token, {
          secret: this.secret(),
          algorithms: ['HS256'],
        });
        if (
          payload.purpose === 'admin-confirmation' &&
          Number(payload.sub) === Number(request.user.userId)
        ) {
          return;
        }
      } catch {
        // Expired or not ours: asked for again below.
      }
    }
    throw new AppError(
      ErrorCodes.CONFIRMATION_REQUIRED,
      'Confirm that it is you first (POST /auth/confirm), then send this again',
      HttpStatus.FORBIDDEN,
    );
  }
}

type Condition = (request: Signed) => boolean;
const CONDITION = 'admin-confirmation:condition';

@Injectable()
export class AdminConfirmationGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly confirmation: AdminConfirmation,
  ) {}

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<Signed>();
    const condition = this.reflector.get<Condition | undefined>(
      CONDITION,
      context.getHandler(),
    );
    if (!condition || condition(request)) this.confirmation.assert(request);
    return true;
  }
}

// Written ABOVE the route's other @UseGuards, so the person is known and
// allowed before they are asked to confirm (Nest runs the lowest first).
// The condition sees the body before validation: it must say yes to
// anything it does not recognise.
export function RequiresConfirmation(condition?: Condition) {
  return applyDecorators(
    SetMetadata(CONDITION, condition),
    UseGuards(AdminConfirmationGuard),
  );
}

@Global()
@Module({
  providers: [AdminConfirmation],
  exports: [AdminConfirmation],
})
export class AdminConfirmationModule {}
