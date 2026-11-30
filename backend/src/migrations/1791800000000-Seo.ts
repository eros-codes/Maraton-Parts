// Basic SEO: a search-result title and description per product, and per
// fixed storefront page (seo_pages). Empty means "use the page's own".
import { MigrationInterface, QueryRunner } from 'typeorm';

export class Seo1791800000000 implements MigrationInterface {
  name = 'Seo1791800000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    if (!(await queryRunner.hasColumn('products', 'meta_title'))) {
      await queryRunner.query(
        'ALTER TABLE `products` ADD `meta_title` varchar(70) NULL, ADD `meta_description` varchar(170) NULL',
      );
    }
    if (!(await queryRunner.hasTable('seo_pages'))) {
      await queryRunner.query(
        'CREATE TABLE `seo_pages` (' +
          '`key` varchar(40) NOT NULL, ' +
          '`title` varchar(70) NULL, ' +
          '`description` varchar(170) NULL, ' +
          '`updated_at` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6), ' +
          'PRIMARY KEY (`key`)' +
          ') ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci',
      );
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    if (await queryRunner.hasTable('seo_pages')) {
      await queryRunner.query('DROP TABLE `seo_pages`');
    }
    if (await queryRunner.hasColumn('products', 'meta_title')) {
      await queryRunner.query(
        'ALTER TABLE `products` DROP COLUMN `meta_description`, DROP COLUMN `meta_title`',
      );
    }
  }
}
