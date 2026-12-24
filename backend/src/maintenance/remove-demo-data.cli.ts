// Command line of remove-demo-data.ts. On the server it is run through
// `sudo maraton clean-demo`, which backs up first and asks before deleting.
//
//   npm run demo:remove                       # only says what it would do
//   npm run demo:remove -- --yes [--everyone] [--zero-stock]
import 'dotenv/config';
import dataSource from '../data-source';
import { inspectDemoData, removeDemoData } from './remove-demo-data';

async function main() {
  const has = (flag: string) => process.argv.includes(flag);
  await dataSource.initialize();
  try {
    if (has('--yes')) {
      await removeDemoData(dataSource, {
        everyone: has('--everyone'),
        zeroStock: has('--zero-stock'),
        clearWallets: process.env.ZARINPAL_MODE !== 'production',
      });
    }
    const report = await inspectDemoData(dataSource.manager);
    if (has('--json')) {
      console.log(JSON.stringify(report));
      return;
    }
    console.log(
      `demo accounts: ${report.demoUsers}, their orders: ${report.demoOrders}, demo discount codes: ${report.codes}`,
    );
    console.log(
      `products: ${report.ownProducts} added by the shop, ${report.seededProducts} from the first catalogue (all stay)`,
    );
    console.log(`admins that stay: ${report.admins.join(', ') || 'none'}`);
    for (const { mobile, orders, wallet } of report.customers) {
      console.log(
        `other account: ${mobile}  orders: ${orders}  wallet: ${wallet}`,
      );
    }
  } finally {
    await dataSource.destroy();
  }
}

main().catch((error: Error) => {
  console.error(error.message);
  process.exit(1);
});
