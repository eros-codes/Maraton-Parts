import * as bcrypt from 'bcrypt';
import { DataSource, EntityManager } from 'typeorm';
import { queryRows } from '../common/database/raw-query';
import { DEMO_ACCOUNT_MOBILES } from '../common/demo/demo-accounts';
import userRoleEnum from '../users/enums/userRoleEnum';
import { CATALOGUE } from '../seeds/catalog/catalog-data';

// Turns a demo into a shop: takes out what `seed:mock` invented (people,
// orders, wallets, reviews, tickets, returns, discount codes) and leaves
// what the shop's owner made. Products, categories, brands, pictures,
// banners, articles, shipping and SEO settings are never deleted.

const DEMO_PASSWORD = 'Passw0rd1';
const DEMO_CODES = [
  'WELCOME10',
  'GARAGE7',
  'DAYCO12',
  'TABRIZ150',
  'BEARING15',
];

export interface RemoveDemoOptions {
  // Every customer, order, wallet, review and ticket, not only the seed's.
  // For a shop that has not opened yet, where the rest are its own tests.
  everyone?: boolean;
  // Stock of the seeded products back to 0: the numbers were invented too.
  zeroStock?: boolean;
  // Money in the wallets that stay. On the sandbox gateway none was paid.
  clearWallets?: boolean;
}

export interface DemoReport {
  demoUsers: number;
  demoOrders: number;
  codes: number;
  seededProducts: number;
  ownProducts: number;
  // Admins that stay. Without one nobody could open the panel afterwards.
  admins: string[];
  // Accounts that did not come from the seed.
  customers: Array<{ mobile: string; orders: number; wallet: number }>;
}

const count = async (
  manager: EntityManager,
  sql: string,
  parameters: unknown[] = [],
) => {
  const [row] = await queryRows<{ n: number | string }>(
    manager,
    sql,
    parameters,
  );
  return Number(row?.n ?? 0);
};

// The seed hashes its password once and gives that one hash to everybody it
// makes. bcrypt salts every hash, so two real accounts never share one, even
// with the same password: that is how the invented people are told from a
// real customer. The four published accounts count as long as they still
// have the published password.
async function findDemoUsers(manager: EntityManager): Promise<number[]> {
  const rows = await queryRows<{
    id: number;
    mobile: string;
    password: string;
  }>(manager, 'SELECT `id`, `mobile`, `password` FROM `users`');
  const byHash = new Map<string, typeof rows>();
  for (const row of rows) {
    byHash.set(row.password, [...(byHash.get(row.password) ?? []), row]);
  }
  const ids: number[] = [];
  for (const [hash, people] of byHash) {
    const suspect =
      people.length > 1 ||
      people.some(({ mobile }) => DEMO_ACCOUNT_MOBILES.includes(mobile));
    if (suspect && hash && (await bcrypt.compare(DEMO_PASSWORD, hash))) {
      ids.push(...people.map(({ id }) => id));
    }
  }
  return ids;
}

// `IN ()` is not SQL: an id nobody has stands in for an empty list.
const list = (ids: number[]) => (ids.length ? ids : [0]);

export async function inspectDemoData(
  manager: EntityManager,
): Promise<DemoReport> {
  const demo = list(await findDemoUsers(manager));
  const slugs = CATALOGUE.map(({ slug }) => slug);
  const admins = await queryRows<{ mobile: string }>(
    manager,
    'SELECT `mobile` FROM `users` WHERE `role` = ? AND `deletedAt` IS NULL AND `id` NOT IN (?) ORDER BY `id`',
    [userRoleEnum.AdminUser, demo],
  );
  const customers = await queryRows<{
    mobile: string;
    orders: string;
    wallet: string | null;
  }>(
    manager,
    'SELECT u.`mobile`, ' +
      '(SELECT COUNT(*) FROM `order` o WHERE o.`userId` = u.`id`) AS orders, ' +
      '(SELECT SUM(w.`amount`) FROM `wallets` w WHERE w.`user_id` = u.`id`) AS wallet ' +
      'FROM `users` u WHERE u.`role` <> ? AND u.`id` NOT IN (?) ORDER BY u.`id`',
    [userRoleEnum.AdminUser, demo],
  );
  return {
    demoUsers: await count(
      manager,
      'SELECT COUNT(*) AS n FROM `users` WHERE `id` IN (?)',
      [demo],
    ),
    demoOrders: await count(
      manager,
      'SELECT COUNT(*) AS n FROM `order` WHERE `userId` IN (?)',
      [demo],
    ),
    codes: await count(
      manager,
      'SELECT COUNT(*) AS n FROM `discount_codes` WHERE `code` IN (?)',
      [DEMO_CODES],
    ),
    seededProducts: await count(
      manager,
      'SELECT COUNT(*) AS n FROM `products` WHERE `deleted_at` IS NULL AND `slug` IN (?)',
      [slugs],
    ),
    ownProducts: await count(
      manager,
      'SELECT COUNT(*) AS n FROM `products` WHERE `deleted_at` IS NULL AND `slug` NOT IN (?)',
      [slugs],
    ),
    admins: admins.map(({ mobile }) => mobile),
    customers: customers.map((row) => ({
      mobile: row.mobile,
      orders: Number(row.orders),
      wallet: Number(row.wallet ?? 0),
    })),
  };
}

export async function removeDemoData(
  dataSource: DataSource,
  options: RemoveDemoOptions = {},
): Promise<void> {
  // One transaction: either all of it goes or nothing does.
  await dataSource.transaction(async (manager) => {
    const demo = await findDemoUsers(manager);
    const [owner] = await queryRows<{ id: number }>(
      manager,
      'SELECT `id` FROM `users` WHERE `role` = ? AND `deletedAt` IS NULL AND `id` NOT IN (?) ORDER BY `id` LIMIT 1',
      [userRoleEnum.AdminUser, list(demo)],
    );
    if (!owner) {
      throw new Error(
        'There is no admin account besides the demo one - make one first, or nobody can open the panel.',
      );
    }

    const others = options.everyone
      ? await queryRows<{ id: number }>(
          manager,
          'SELECT `id` FROM `users` WHERE `role` <> ?',
          [userRoleEnum.AdminUser],
        )
      : [];
    const people = list([...new Set([...demo, ...others.map(({ id }) => id)])]);

    // --- orders. Their lines do not go by themselves; returns, return lines
    // and queued messages do.
    const orders = options.everyone
      ? await queryRows<{ id: number }>(manager, 'SELECT `id` FROM `order`')
      : await queryRows<{ id: number }>(
          manager,
          'SELECT `id` FROM `order` WHERE `userId` IN (?)',
          [people],
        );
    const orderIds = list(orders.map(({ id }) => id));
    await manager.query('DELETE FROM `order_items` WHERE `order_id` IN (?)', [
      orderIds,
    ]);
    await manager.query('DELETE FROM `order` WHERE `id` IN (?)', [orderIds]);

    // --- wallets, which hold on to their history the same way.
    const wallets = await queryRows<{ id: number }>(
      manager,
      options.everyone || options.clearWallets
        ? 'SELECT `id` FROM `wallets`'
        : 'SELECT `id` FROM `wallets` WHERE `user_id` IN (?)',
      [people],
    );
    const walletIds = list(wallets.map(({ id }) => id));
    for (const table of ['wallet_transactions', 'wallet_charge_requests']) {
      await manager.query(
        `DELETE FROM \`${table}\` WHERE \`walletId\` IN (?)`,
        [walletIds],
      );
    }
    await manager.query('DELETE FROM `wallets` WHERE `id` IN (?)', [walletIds]);

    // --- what the shop answered to a real customer while signed in with the
    // demo's admin account stays, under the real admin's name.
    await manager.query(
      'UPDATE `tickets` t INNER JOIN `tickets` p ON p.`id` = t.`replyToId` ' +
        'SET t.`userId` = ? WHERE t.`userId` IN (?) AND p.`userId` NOT IN (?)',
      [owner.id, people, people],
    );
    await manager.query(
      'UPDATE `comments` c INNER JOIN `comments` p ON p.`id` = c.`parent_id` ' +
        'SET c.`user_id` = ? WHERE c.`user_id` IN (?) AND p.`user_id` NOT IN (?)',
      [owner.id, people, people],
    );

    // --- support tickets, with every answer below them.
    const doomed = new Set<number>();
    let level = await queryRows<{ id: number }>(
      manager,
      'SELECT `id` FROM `tickets` WHERE `userId` IN (?)',
      [people],
    );
    while (level.length) {
      const fresh = level.map(({ id }) => id).filter((id) => !doomed.has(id));
      if (!fresh.length) break;
      fresh.forEach((id) => doomed.add(id));
      level = await queryRows<{ id: number }>(
        manager,
        'SELECT `id` FROM `tickets` WHERE `replyToId` IN (?)',
        [fresh],
      );
    }
    const tickets = list([...doomed]);
    await manager.query(
      'UPDATE `tickets` SET `replyToId` = NULL WHERE `id` IN (?)',
      [tickets],
    );
    await manager.query('DELETE FROM `tickets` WHERE `id` IN (?)', [tickets]);

    // --- codes and sign-in leftovers of numbers that are going away.
    for (const table of ['otp_verifications', 'login_lockouts']) {
      await manager.query(
        `DELETE FROM \`${table}\` WHERE \`mobile\` IN (SELECT \`mobile\` FROM \`users\` WHERE \`id\` IN (?))`,
        [people],
      );
    }

    // --- the people. Addresses, baskets, bookmarks, reviews (and answers to
    // them), sessions and stock alerts go with them.
    await manager.query('DELETE FROM `users` WHERE `id` IN (?)', [people]);

    // --- the seed's discount codes. One that an order still points at cannot
    // be deleted, so it ends here instead.
    await manager.query(
      'DELETE FROM `discount_codes` WHERE `code` IN (?) ' +
        'AND `id` NOT IN (SELECT `discount_id` FROM `order` WHERE `discount_id` IS NOT NULL)',
      [DEMO_CODES],
    );

    await manager.query(
      'UPDATE `discount_codes` SET `expires_at` = NOW() WHERE `code` IN (?)',
      [DEMO_CODES],
    );

    // --- what was counted from all of that, counted again from what is left.
    await manager.query(
      'UPDATE `products` p SET ' +
        'p.`sales_count` = COALESCE((SELECT SUM(oi.`quantity`) FROM `order_items` oi ' +
        'INNER JOIN `order` o ON o.`id` = oi.`order_id` WHERE oi.`product_id` = p.`id` ' +
        "AND o.`status` IN ('paid', 'processing', 'sent', 'delivered')), 0), " +
        'p.`rating_avg` = COALESCE((SELECT ROUND(AVG(c.`rate`), 2) FROM `comments` c ' +
        "WHERE c.`product_id` = p.`id` AND c.`status` = 'approved' AND c.`deleted_at` IS NULL), 0), " +
        'p.`rating_count` = (SELECT COUNT(c.`rate`) FROM `comments` c ' +
        "WHERE c.`product_id` = p.`id` AND c.`status` = 'approved' AND c.`deleted_at` IS NULL), " +
        // Named, because the column renews itself on any other change and the
        // sitemap would announce every product as just edited.
        'p.`updated_at` = p.`updated_at`',
    );
    if (options.zeroStock) {
      await manager.query(
        'UPDATE `products` SET `stock` = 0 WHERE `slug` IN (?)',
        [CATALOGUE.map(({ slug }) => slug)],
      );
    }

    // The first real invoice is number 1 - but never while an order that
    // stays already carries a number.
    if ((await count(manager, 'SELECT COUNT(*) AS n FROM `order`')) === 0) {
      await manager.query('DELETE FROM `invoice_sequences`');
    }
  });
}
