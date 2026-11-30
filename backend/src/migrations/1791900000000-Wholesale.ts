// Wholesale: a wholesale price and minimum quantity per product, and the
// partner (wholesale buyer) request on each user.
import { MigrationInterface, QueryRunner } from 'typeorm';

export class Wholesale1791900000000 implements MigrationInterface {
  name = 'Wholesale1791900000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    if (!(await queryRunner.hasColumn('products', 'wholesale_price'))) {
      await queryRunner.query(
        'ALTER TABLE `products` ' +
          'ADD `wholesale_price` int UNSIGNED NULL, ' +
          'ADD `wholesale_min_qty` int UNSIGNED NOT NULL DEFAULT 1',
      );
    }
    if (!(await queryRunner.hasColumn('users', 'partner_status'))) {
      await queryRunner.query(
        'ALTER TABLE `users` ' +
          "ADD `partner_status` enum('none','pending','approved','rejected') NOT NULL DEFAULT 'none', " +
          'ADD `partner_business_name` varchar(120) NULL, ' +
          'ADD `partner_note` varchar(500) NULL, ' +
          'ADD `partner_review_note` varchar(300) NULL, ' +
          'ADD `partner_requested_at` datetime NULL, ' +
          'ADD `partner_reviewed_at` datetime NULL',
      );
      await queryRunner.query(
        'CREATE INDEX `IDX_users_partner_status` ON `users` (`partner_status`)',
      );
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    if (await queryRunner.hasColumn('users', 'partner_status')) {
      await queryRunner.query(
        'DROP INDEX `IDX_users_partner_status` ON `users`',
      );
      await queryRunner.query(
        'ALTER TABLE `users` ' +
          'DROP COLUMN `partner_reviewed_at`, DROP COLUMN `partner_requested_at`, ' +
          'DROP COLUMN `partner_review_note`, DROP COLUMN `partner_note`, ' +
          'DROP COLUMN `partner_business_name`, DROP COLUMN `partner_status`',
      );
    }
    if (await queryRunner.hasColumn('products', 'wholesale_price')) {
      await queryRunner.query(
        'ALTER TABLE `products` DROP COLUMN `wholesale_min_qty`, DROP COLUMN `wholesale_price`',
      );
    }
  }
}
