// "Tell me when it is back in stock" requests. See StockAlertsService.
import { MigrationInterface, QueryRunner } from 'typeorm';

export class StockAlerts1791700000000 implements MigrationInterface {
  name = 'StockAlerts1791700000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    if (await queryRunner.hasTable('stock_alerts')) return;
    await queryRunner.query(
      'CREATE TABLE `stock_alerts` (' +
        '`id` int NOT NULL AUTO_INCREMENT, ' +
        '`product_id` int NOT NULL, ' +
        '`user_id` int NOT NULL, ' +
        '`created_at` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6), ' +
        '`notified_at` datetime NULL, ' +
        'PRIMARY KEY (`id`), ' +
        'UNIQUE INDEX `UQ_stock_alert_product_user` (`product_id`, `user_id`), ' +
        'INDEX `IDX_stock_alert_pending` (`notified_at`, `product_id`), ' +
        'CONSTRAINT `FK_stock_alert_product` FOREIGN KEY (`product_id`) REFERENCES `products` (`id`) ON DELETE CASCADE, ' +
        'CONSTRAINT `FK_stock_alert_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE' +
        ') ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci',
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    if (await queryRunner.hasTable('stock_alerts')) {
      await queryRunner.query('DROP TABLE `stock_alerts`');
    }
  }
}
