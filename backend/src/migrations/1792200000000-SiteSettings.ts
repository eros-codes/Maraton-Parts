// Settings the panel edits on the storefront: for now the shop's Instagram
// and Telegram links (which used to be .env only).
import { MigrationInterface, QueryRunner } from 'typeorm';

export class SiteSettings1792200000000 implements MigrationInterface {
  name = 'SiteSettings1792200000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    if (await queryRunner.hasTable('site_settings')) return;
    await queryRunner.query(
      'CREATE TABLE `site_settings` (' +
        '`key` varchar(60) NOT NULL, ' +
        '`value` varchar(500) NULL, ' +
        '`updated_at` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6), ' +
        'PRIMARY KEY (`key`)' +
        ') ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci',
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    if (await queryRunner.hasTable('site_settings')) {
      await queryRunner.query('DROP TABLE `site_settings`');
    }
  }
}
