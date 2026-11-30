// Articles, edited in the panel: an uploaded PDF or a link elsewhere.
// Starts with the six PDFs the storefront ships in public/articles.
import { MigrationInterface, QueryRunner } from 'typeorm';

const ARTICLES = [
  [
    'wheel-bearing-failure.pdf',
    'راهنمای تشخیص خرابی بلبرینگ چرخ',
    'از صدای وزوز در سرعت بالا تا لقی چرخ؛ چطور بفهمیم کدام بلبرینگ خراب است.',
  ],
  [
    'timing-belt-interval.pdf',
    'تسمه تایم را کی عوض کنیم؟',
    'دوره‌ی تعویض، نشانه‌های فرسودگی و انتخاب تسمه‌ی درست برای موتور.',
  ],
  [
    'belt-and-tensioner-together.pdf',
    'چرا تسمه و بلبرینگ سفت‌کن را با هم عوض کنیم؟',
    'یک دستمزد برای دو قطعه، و تسمه‌ای که زودتر از موعد پاره نمی‌شود.',
  ],
  [
    'reading-bearing-codes.pdf',
    'شماره فنی بلبرینگ را چطور بخوانیم؟',
    '2RS، ZZ و C3 یعنی چه و اندازه‌ها از کجای شماره خوانده می‌شوند.',
  ],
  [
    'ball-vs-roller.pdf',
    'بلبرینگ ساچمه‌ای یا رولبرینگ مخروطی؟',
    'تفاوت دو نوع اصلی و اینکه هر کدام در کجای خودرو به کار می‌رود.',
  ],
  [
    'bearing-installation-mistakes.pdf',
    'اشتباهات رایج در نصب بلبرینگ',
    'ضربه‌ی چکش، گشتاور مهره و جهت حلقه‌ی ABS؛ چیزهایی که بلبرینگ نو را خراب می‌کند.',
  ],
];

export class Articles1792100000000 implements MigrationInterface {
  name = 'Articles1792100000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    if (await queryRunner.hasTable('articles')) return;
    await queryRunner.query(
      'CREATE TABLE `articles` (' +
        '`id` int NOT NULL AUTO_INCREMENT, ' +
        '`title` varchar(120) NOT NULL, ' +
        '`summary` varchar(250) NULL, ' +
        "`kind` enum('pdf','link') NOT NULL DEFAULT 'link', " +
        '`url` varchar(500) NULL, ' +
        '`file_key` varchar(255) NULL, ' +
        '`show_in_footer` tinyint NOT NULL DEFAULT 1, ' +
        '`sort_order` int NOT NULL DEFAULT 0, ' +
        '`is_active` tinyint NOT NULL DEFAULT 1, ' +
        '`created_at` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6), ' +
        '`updated_at` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6), ' +
        'INDEX `IDX_articles_active_order` (`is_active`, `sort_order`), ' +
        'PRIMARY KEY (`id`)' +
        ') ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci',
    );
    let order = 10;
    for (const [file, title, summary] of ARTICLES) {
      await queryRunner.query(
        "INSERT INTO `articles` (`title`, `summary`, `kind`, `url`, `sort_order`) VALUES (?, ?, 'pdf', ?, ?)",
        [title, summary, `/articles/${file}`, order],
      );
      order += 10;
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    if (await queryRunner.hasTable('articles')) {
      await queryRunner.query('DROP TABLE `articles`');
    }
  }
}
