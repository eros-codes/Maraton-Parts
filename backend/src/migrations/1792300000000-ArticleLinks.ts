// An article shown as related reading on product pages: linked to
// categories (and so to every product in them) or to products directly.
import { MigrationInterface, QueryRunner } from 'typeorm';

export class ArticleLinks1792300000000 implements MigrationInterface {
  name = 'ArticleLinks1792300000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    if (!(await queryRunner.hasTable('article_categories'))) {
      await queryRunner.query(
        'CREATE TABLE `article_categories` (' +
          '`article_id` int NOT NULL, ' +
          '`category_id` int NOT NULL, ' +
          'INDEX `IDX_article_categories_category` (`category_id`), ' +
          'PRIMARY KEY (`article_id`, `category_id`), ' +
          'CONSTRAINT `FK_article_categories_article` FOREIGN KEY (`article_id`) REFERENCES `articles` (`id`) ON DELETE CASCADE, ' +
          'CONSTRAINT `FK_article_categories_category` FOREIGN KEY (`category_id`) REFERENCES `categories` (`id`) ON DELETE CASCADE' +
          ') ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci',
      );
    }
    if (!(await queryRunner.hasTable('article_products'))) {
      await queryRunner.query(
        'CREATE TABLE `article_products` (' +
          '`article_id` int NOT NULL, ' +
          '`product_id` int NOT NULL, ' +
          'INDEX `IDX_article_products_product` (`product_id`), ' +
          'PRIMARY KEY (`article_id`, `product_id`), ' +
          'CONSTRAINT `FK_article_products_article` FOREIGN KEY (`article_id`) REFERENCES `articles` (`id`) ON DELETE CASCADE, ' +
          'CONSTRAINT `FK_article_products_product` FOREIGN KEY (`product_id`) REFERENCES `products` (`id`) ON DELETE CASCADE' +
          ') ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci',
      );
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    if (await queryRunner.hasTable('article_products')) {
      await queryRunner.query('DROP TABLE `article_products`');
    }
    if (await queryRunner.hasTable('article_categories')) {
      await queryRunner.query('DROP TABLE `article_categories`');
    }
  }
}
