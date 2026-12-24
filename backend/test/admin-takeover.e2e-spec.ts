import { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { assertDisposableTestDatabase } from './assert-test-database';
import { bootApp, confirmationFor, createAccount } from './shop-helpers';
import userRoleEnum from '../src/users/enums/userRoleEnum';
import { CONFIRMATION_HEADER } from '../src/common/security/admin-confirmation';

assertDisposableTestDatabase();

// Someone holds an admin's access token - from a script on the page, or a
// laptop left open - and nothing else. What they must not be able to do is
// keep the shop: every way that worked before is tried here.
describe('A stolen admin session (e2e)', () => {
  let app: INestApplication;
  let dataSource: DataSource;
  let admin: { id: number; mobile: string; token: string };
  let other: { id: number; mobile: string; token: string };
  let customer: { id: number; token: string };
  let walletId: number;

  const api = () => request(app.getHttpServer());
  const as = (req: request.Test, token = admin.token) =>
    req.set('Authorization', `Bearer ${token}`);
  let counter = 0;
  const newUser = (role?: unknown) => ({
    mobile: `0915${(Date.now() + counter++).toString().slice(-7)}`,
    display_name: 'x',
    password: 'Another1Pass',
    ...(role === undefined ? {} : { role }),
  });
  const rows = (sql: string, parameters: unknown[]): Promise<any[]> =>
    dataSource.query(sql, parameters);

  beforeAll(async () => {
    app = await bootApp();
    dataSource = app.get(DataSource);
    admin = await createAccount(app, userRoleEnum.AdminUser);
    other = await createAccount(app, userRoleEnum.AdminUser);
    customer = await createAccount(app, userRoleEnum.NormalUser, {
      walletAmount: 1000,
    });
    [{ id: walletId }] = await rows(
      'SELECT id FROM wallets WHERE user_id = ?',
      [customer.id],
    );
  }, 60_000);

  afterAll(async () => {
    await app?.close();
  });

  const attacks = (): Array<[string, () => request.Test]> => [
    ['a new admin', () => api().post('/users').send(newUser('admin'))],
    [
      'a new admin, disguised',
      () =>
        api()
          .post('/users')
          .send(newUser(['admin'])),
    ],
    [
      "another admin's password",
      () => api().patch(`/users/${other.id}`).send({ password: 'Hacked1234x' }),
    ],
    [
      'their own password without the old one',
      () => api().patch(`/users/${admin.id}`).send({ password: 'Hacked1234x' }),
    ],
    [
      'promoting a customer',
      () => api().patch(`/users/${customer.id}/role`).send({ role: 'admin' }),
    ],
    [
      "resetting another's 2FA",
      () => api().delete(`/auth/2fa/users/${other.id}`),
    ],
    ['registering their own phone', () => api().post('/auth/2fa/setup')],
    ['deleting an admin', () => api().delete(`/users/${other.id}`)],
    [
      'making money',
      () => api().patch(`/wallets/${walletId}/charge`).send({ amount: 5 }),
    ],
    [
      'taking money',
      () => api().patch(`/wallets/${walletId}/withdraw`).send({ amount: 5 }),
    ],
  ];

  it('is refused every action that would let them stay', async () => {
    for (const [name, attempt] of attacks()) {
      const res = await as(attempt());
      expect([name, res.status, res.body.code]).toEqual([
        name,
        403,
        'CONFIRMATION_REQUIRED',
      ]);
    }
  });

  it('cannot forge the confirmation, or borrow one', async () => {
    const jwt = app.get(JwtService, { strict: false });
    const someoneElses = await confirmationFor(app, other.token);
    for (const token of [
      admin.token,
      jwt.sign({ sub: admin.id, purpose: 'admin-confirmation' }),
      someoneElses[CONFIRMATION_HEADER],
      'x.y.z',
    ]) {
      const res = await as(api().post('/users'))
        .set(CONFIRMATION_HEADER, token)
        .send(newUser('admin'));
      expect(res.body.code).toBe('CONFIRMATION_REQUIRED');
    }
    // Nor is a confirmation a way to sign in.
    const signIn = await as(
      api().get('/users'),
      someoneElses[CONFIRMATION_HEADER],
    );
    expect(signIn.status).toBe(401);
  });

  it('cannot guess the password through the confirmation', async () => {
    const guessed = await createAccount(app, userRoleEnum.AdminUser);
    const codes: string[] = [];
    for (let i = 0; i < 6; i += 1) {
      const res = await as(api().post('/auth/confirm'), guessed.token).send({
        password: `Guess${i}Guess`,
      });
      codes.push(res.body.code);
    }
    expect(codes.slice(4)).toEqual(['ACCOUNT_LOCKED', 'ACCOUNT_LOCKED']);
  });

  it('is not open to customers', async () => {
    const res = await as(api().post('/auth/confirm'), customer.token).send({
      password: 'TestPassword123',
    });
    expect(res.status).toBe(403);
  });

  it('lets the real admin through, and everyday work without asking', async () => {
    const everyday = await as(api().post('/users')).send(newUser());
    expect(everyday.status).toBe(201);

    const confirmed = await confirmationFor(app, admin.token);
    const made = await as(api().post('/users'))
      .set(confirmed)
      .send(newUser('admin'));
    expect(made.status).toBe(201);
    const charged = await as(api().patch(`/wallets/${walletId}/charge`))
      .set(confirmed)
      .send({ amount: 5 });
    expect(charged.status).toBe(200);

    // And it leaves a trace: who set whose password, never the password.
    const set = await as(api().patch(`/users/${other.id}`))
      .set(confirmed)
      .send({ password: 'Fresh1Password' });
    expect(set.status).toBe(200);
    const log = await rows(
      'SELECT action, actor_id, changes FROM audit_logs WHERE entity_id = ? ORDER BY id DESC LIMIT 2',
      [other.id],
    );
    expect(log.map(({ action }) => action).sort()).toEqual([
      'security.admin_password_changed',
      'user.password_set',
    ]);
    expect(JSON.stringify(log)).not.toContain('Fresh1Password');
  });

  it('expires a day after the panel was last used', async () => {
    const login = await api()
      .post('/auth/login')
      .send({ mobile: admin.mobile, password: 'TestPassword123' });
    expect(login.status).toBe(200);
    const [{ hours }] = await rows(
      'SELECT TIMESTAMPDIFF(MINUTE, createdAt, expiresAt) / 60 AS hours FROM refresh_tokens WHERE userId = ? ORDER BY id DESC LIMIT 1',
      [admin.id],
    );
    expect(Math.round(Number(hours))).toBe(24);
  });

  it('refuses weak passwords wherever one is set', async () => {
    for (const password of ['abcd1234', 'Aa123456', 'P@ssw0rd1', 'Short1a']) {
      const register = await api()
        .post('/auth/register')
        .send({ ...newUser(), password });
      expect([password, register.status]).toEqual([password, 400]);
      const staff = await as(api().post('/users')).send({
        ...newUser(),
        password,
      });
      expect([password, staff.status]).toEqual([password, 400]);
    }
  });

  it('sends one code, not five, to five requests at once', async () => {
    const { mobile, id } = await createAccount(app, userRoleEnum.NormalUser);
    await api().post('/auth/forgot-password').send({ mobile });
    // The cooldown is over.
    await rows(
      'UPDATE otp_verifications SET lastSentAt = lastSentAt - INTERVAL 5 MINUTE WHERE mobile = ?',
      [mobile],
    );
    const burst = await Promise.all(
      [1, 2, 3, 4].map(() =>
        api().post('/auth/forgot-password').send({ mobile }),
      ),
    );
    expect(id).toBeTruthy();
    expect(burst.filter(({ status }) => status === 201)).toHaveLength(1);
  });
});
