import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { JwtService } from '@nestjs/jwt';
import request from 'supertest';
import type { App } from 'supertest/types';
import { DataSource } from 'typeorm';
import * as bcrypt from 'bcrypt';
import cookieParser from 'cookie-parser';
import { CONFIRMATION_HEADER } from '../src/common/security/admin-confirmation';
import { AppModule } from '../src/app.module';
import { createValidationPipe } from '../src/common/validation/persian-validation';
import { User } from '../src/users/entities/user.entity';
import { Wallet } from '../src/wallets/entities/wallet.entity';
import { Address } from '../src/address/entities/address.entity';
import userRoleEnum from '../src/users/enums/userRoleEnum';

// Shared setup for the shop-level e2e suites. Accounts are created
// straight through the data source rather than the registration flow:
// these suites are about what happens AFTER someone has an account, and
// registration needs an SMS provider to hand over a code.
export const PASSWORD = 'TestPassword123';

export async function bootApp(): Promise<INestApplication> {
  const moduleFixture = await Test.createTestingModule({
    imports: [AppModule],
  }).compile();

  const app = moduleFixture.createNestApplication();
  app.use(cookieParser());
  // Built from the same function main.ts uses, so the suite exercises the
  // exact pipe production runs - including its Persian messages.
  app.useGlobalPipes(createValidationPipe());
  await app.init();
  return app;
}

export async function createAccount(
  app: INestApplication,
  role: userRoleEnum,
  options: { walletAmount?: number; withAddress?: boolean } = {},
): Promise<{ id: number; mobile: string; token: string; addressId?: number }> {
  const dataSource = app.get(DataSource);
  // Unique per run, so re-running a suite never collides on the mobile
  // unique index and no cleanup step is needed.
  const mobile = `09${Date.now().toString().slice(-8)}${Math.floor(Math.random() * 10)}`;

  const users = dataSource.getRepository(User);
  const user = await users.save(
    users.create({
      mobile,
      display_name: 'E2E user',
      password: await bcrypt.hash(PASSWORD, 10),
      role,
    }),
  );

  if (options.walletAmount) {
    const wallets = dataSource.getRepository(Wallet);
    await wallets.save(
      wallets.create({ user, amount: options.walletAmount, is_active: true }),
    );
  }

  let addressId: number | undefined;
  if (options.withAddress) {
    const addresses = dataSource.getRepository(Address);
    const address = await addresses.save(
      addresses.create({
        user,
        province: 'تهران',
        city: 'تهران',
        address: 'خیابان آزادی، پلاک ۱',
        postal_code: '1234567890',
        receiver_mobile: mobile,
      }),
    );
    addressId = address.id;
  }

  // Signed here with the app's own JwtService and the same claims the login
  // endpoint issues, rather than by calling /auth/login. Every spec shares
  // one IP, and sign-in is rate-limited to five requests a minute, so setup
  // that went through the real endpoint made any spec with more than five
  // accounts fail with 429 for reasons unrelated to what it tests. Signing
  // in itself is covered properly in auth.e2e-spec.ts.
  const token = app.get(JwtService, { strict: false }).sign({
    sub: user.id,
    role: user.role,
  });

  return { id: user.id, mobile, token, addressId };
}

// A unique idempotency key per checkout, as a real client would send.
export const idempotencyKey = (label: string): string =>
  `e2e-${label}-${Date.now()}-${Math.floor(Math.random() * 100000)}`;

// What the panel does before a sensitive action: proves it is the admin,
// and sends the answer along.
export async function confirmationFor(
  app: INestApplication,
  token: string,
  proof: { password?: string; code?: string } = { password: PASSWORD },
): Promise<Record<string, string>> {
  const res = await request(app.getHttpServer() as App)
    .post('/auth/confirm')
    .set('Authorization', `Bearer ${token}`)
    .send(proof);
  const body = res.body as { data?: { confirmationToken?: string } };
  return { [CONFIRMATION_HEADER]: body.data?.confirmationToken ?? '' };
}
