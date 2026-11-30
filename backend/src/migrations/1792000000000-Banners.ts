// The hero slider's banners, edited in the panel. Starts with the three
// slides the storefront had written into its code.
import { MigrationInterface, QueryRunner } from 'typeorm';

const SLIDES = [
  {
    eyebrow: 'اصل ایتالیا',
    title: 'تسمه تایم دایکو',
    subtitle: 'برای پراید، پژو ۴۰۵، ۲۰۶، سمند و ال ۹۰ — با کیت بلبرینگ سفت‌کن.',
    cta: 'دیدن تسمه‌ها',
    link: '/products?search=دایکو',
    image: '/banners/dayco-timing-belt.webp',
    tint: 'cream',
  },
  {
    eyebrow: 'ساخت تبریز',
    title: 'بلبرینگ چرخ IBTICO',
    subtitle:
      'بلبرینگ و توپی چرخ با شماره فنی دقیق، ارسال سریع به سراسر ایران.',
    cta: 'دیدن بلبرینگ‌ها',
    link: '/products?search=چرخ',
    image: '/banners/ibtico-wheel-bearing.webp',
    tint: 'stone',
  },
  {
    eyebrow: 'آماده‌ی نصب',
    title: 'توپی چرخ ABS',
    subtitle: 'توپی کامل با بلبرینگ و چرخ‌دنده‌ی ABS برای پژو ۴۰۵ و ۲۰۶.',
    cta: 'دیدن توپی‌ها',
    link: '/products?search=توپی',
    image: '/banners/wheel-hub-abs.webp',
    tint: 'wheat',
  },
];

export class Banners1792000000000 implements MigrationInterface {
  name = 'Banners1792000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    if (await queryRunner.hasTable('banners')) return;
    await queryRunner.query(
      'CREATE TABLE `banners` (' +
        '`id` int NOT NULL AUTO_INCREMENT, ' +
        '`eyebrow` varchar(60) NULL, ' +
        '`title` varchar(80) NOT NULL, ' +
        '`subtitle` varchar(200) NULL, ' +
        '`cta_label` varchar(40) NULL, ' +
        '`link` varchar(300) NULL, ' +
        '`image_url` varchar(500) NULL, ' +
        '`image_key` varchar(255) NULL, ' +
        "`tint` varchar(20) NOT NULL DEFAULT 'cream', " +
        '`sort_order` int NOT NULL DEFAULT 0, ' +
        '`is_active` tinyint NOT NULL DEFAULT 1, ' +
        '`created_at` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6), ' +
        '`updated_at` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6), ' +
        'INDEX `IDX_banners_active_order` (`is_active`, `sort_order`), ' +
        'PRIMARY KEY (`id`)' +
        ') ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci',
    );
    let order = 10;
    for (const slide of SLIDES) {
      await queryRunner.query(
        'INSERT INTO `banners` (`eyebrow`, `title`, `subtitle`, `cta_label`, `link`, `image_url`, `tint`, `sort_order`) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
        [
          slide.eyebrow,
          slide.title,
          slide.subtitle,
          slide.cta,
          slide.link,
          slide.image,
          slide.tint,
          order,
        ],
      );
      order += 10;
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    if (await queryRunner.hasTable('banners')) {
      await queryRunner.query('DROP TABLE `banners`');
    }
  }
}
