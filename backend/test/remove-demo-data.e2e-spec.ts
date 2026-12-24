import { INestApplication } from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { DataSource } from 'typeorm';
import { assertDisposableTestDatabase } from './assert-test-database';
import { bootApp, createAccount } from './shop-helpers';
import userRoleEnum from '../src/users/enums/userRoleEnum';
import {
  inspectDemoData,
  removeDemoData,
} from '../src/maintenance/remove-demo-data';

assertDisposableTestDatabase();

// `maraton clean-demo` deletes people and orders from a shop that is about
// to open: what it takes for invented, and above all what it leaves alone.
describe('Removing the demo data (e2e)', () => {
  let app: INestApplication;
  let dataSource: DataSource;
  let real: { id: number; mobile: string };
  let admin: { id: number; mobile: string };
  let demo: number[];
  let productId: number;

  const n = async (sql: string, parameters: unknown[] = []) => {
    const rows: Array<{ n: string }> = await dataSource.query(sql, parameters);
    return Number(rows[0].n);
  };
  const insert = async (sql: string, parameters: unknown[]) => {
    const result: { insertId: number } = await dataSource.query(
      sql,
      parameters,
    );
    return result.insertId;
  };
  const order = async (userId: number) => {
    const id = await insert(
      'INSERT INTO `order` (`userId`, `status`, `total_price`, `total_quantity`, `shippingAddressSnapshot`) VALUES (?, ?, 1000, 2, ?)',
      [userId, 'delivered', '{}'],
    );
    await insert(
      'INSERT INTO `order_items` (`order_id`, `product_id`, `quantity`, `price`) VALUES (?, ?, 2, 500)',
      [id, productId],
    );
    return id;
  };

  beforeAll(async () => {
    app = await bootApp();
    dataSource = app.get(DataSource);
    admin = await createAccount(app, userRoleEnum.AdminUser);
    real = await createAccount(app, userRoleEnum.NormalUser, {
      walletAmount: 700,
    });
    // As the seed does it: one hash, given to everybody.
    const shared = await bcrypt.hash('Passw0rd1', 4);
    demo = [];
    for (let index = 0; index < 3; index += 1) {
      demo.push(
        await insert(
          'INSERT INTO `users` (`mobile`, `display_name`, `password`, `role`) VALUES (?, ?, ?, ?)',
          [
            `0913${Date.now().toString().slice(-6)}${index}`,
            'demo',
            shared,
            index === 0 ? 'admin' : 'user',
          ],
        ),
      );
    }
    productId = await insert(
      'INSERT INTO `products` (`title`, `slug`, `price`, `stock`, `description`, `sales_count`, `rating_avg`, `rating_count`) VALUES (?, ?, 500, 9, ?, 99, 1, 7)',
      ['own', `own-${Date.now()}`, 'x'],
    );
  });

  afterAll(async () => {
    await app.close();
  });

  it('does not take a real customer with the same password for a demo one', async () => {
    await dataSource.query('UPDATE `users` SET `password` = ? WHERE `id` = ?', [
      await bcrypt.hash('Passw0rd1', 4),
      real.id,
    ]);
    const report = await inspectDemoData(dataSource.manager);
    expect(report.demoUsers).toBeGreaterThanOrEqual(3);
    expect(report.admins).toContain(admin.mobile);
    expect(report.customers.map(({ mobile }) => mobile)).toContain(real.mobile);
  });

  it('takes the invented people and orders, and leaves the rest', async () => {
    const demoOrder = await order(demo[1]);
    const realOrder = await order(real.id);
    for (const [user, rate] of [
      [demo[2], 1],
      [real.id, 4],
    ]) {
      await insert(
        'INSERT INTO `comments` (`user_id`, `product_id`, `comment`, `rate`, `status`) VALUES (?, ?, ?, ?, ?)',
        [user, productId, 'x', rate, 'approved'],
      );
    }
    const question = await insert(
      'INSERT INTO `tickets` (`userId`, `title`, `subject`, `description`) VALUES (?, ?, ?, ?)',
      [real.id, 'q', 's', 'd'],
    );
    const answer = await insert(
      'INSERT INTO `tickets` (`userId`, `title`, `subject`, `description`, `replyToId`) VALUES (?, ?, ?, ?, ?)',
      [demo[0], 'a', 's', 'd', question],
    );
    const products = await n('SELECT COUNT(*) AS n FROM `products`');

    await removeDemoData(dataSource);

    expect(
      await n('SELECT COUNT(*) AS n FROM `users` WHERE `id` IN (?)', [demo]),
    ).toBe(0);
    expect(
      await n('SELECT COUNT(*) AS n FROM `order` WHERE `id` = ?', [demoOrder]),
    ).toBe(0);
    expect(
      await n('SELECT COUNT(*) AS n FROM `order_items` WHERE `order_id` = ?', [
        realOrder,
      ]),
    ).toBe(1);
    expect(
      await n('SELECT `amount` AS n FROM `wallets` WHERE `user_id` = ?', [
        real.id,
      ]),
    ).toBe(700);
    // The demo admin's answer to a real customer is a real admin's now.
    expect(
      await n(
        'SELECT COUNT(*) AS n FROM `tickets` t INNER JOIN `users` u ON u.`id` = t.`userId` WHERE t.`id` = ? AND u.`role` = ?',
        [answer, 'admin'],
      ),
    ).toBe(1);
    expect(await n('SELECT COUNT(*) AS n FROM `products`')).toBe(products);
    const [row]: Array<Record<string, string>> = await dataSource.query(
      'SELECT `stock`, `sales_count`, `rating_avg`, `rating_count` FROM `products` WHERE `id` = ?',
      [productId],
    );
    expect(Object.values(row).map(Number)).toEqual([9, 2, 4, 1]);
  });

  it('changes nothing when no real admin would be left', async () => {
    const people = await n('SELECT COUNT(*) AS n FROM `users`');
    const admins: Array<{ id: number }> = await dataSource.query(
      'SELECT `id` FROM `users` WHERE `role` = ?',
      ['admin'],
    );
    const ids = admins.map(({ id }) => id);
    const setRole = (role: string) =>
      dataSource.query('UPDATE `users` SET `role` = ? WHERE `id` IN (?)', [
        role,
        ids,
      ]);
    await setRole('user');
    try {
      await expect(
        removeDemoData(dataSource, { everyone: true }),
      ).rejects.toThrow(/admin/);
    } finally {
      await setRole('admin');
    }
    expect(await n('SELECT COUNT(*) AS n FROM `users`')).toBe(people);
  });
});
