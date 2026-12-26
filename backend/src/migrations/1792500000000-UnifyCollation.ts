import { MigrationInterface, QueryRunner } from 'typeorm';

// One collation for the whole database.
//
// The core tables (users, order, products...) were created without a stated
// collation, so each server gave them its own default: utf8mb4_0900_ai_ci on
// MySQL 8. The tables added later (login_lockouts, stock_alerts, banners...)
// were created with utf8mb4_unicode_ci written in. On a MySQL-8 server the two
// never meet quietly: the moment a query compares a string column of one
// against a string column of the other - cleaning the demo data joins
// `login_lockouts.mobile` to `users.mobile` - MySQL refuses with "Illegal mix
// of collations". It passed only where the whole database happened to be
// unicode_ci already.
//
// This brings every table to utf8mb4_unicode_ci - the one the newer tables
// already use, and the one MariaDB and older MySQL also have, unlike 0900 -
// and sets the database's own default so anything created later matches.
const COLLATION = 'utf8mb4_unicode_ci';
const CHARSET = 'utf8mb4';

export class UnifyCollation1792500000000 implements MigrationInterface {
  name = 'UnifyCollation1792500000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    const [{ db }] = (await queryRunner.query('SELECT DATABASE() AS db')) as [
      { db: string },
    ];
    await queryRunner.query(
      `ALTER DATABASE \`${db}\` CHARACTER SET = ${CHARSET} COLLATE = ${COLLATION}`,
    );

    const tables = (await queryRunner.query(
      `SELECT table_name AS name FROM information_schema.tables
       WHERE table_schema = ? AND table_type = 'BASE TABLE'
         AND table_collation <> ?`,
      [db, COLLATION],
    )) as Array<{ name: string }>;

    // A foreign key between two columns whose collation is changing one at a
    // time would, for a moment, join columns that disagree; off while the
    // whole set is converted, back on at the end.
    await queryRunner.query('SET FOREIGN_KEY_CHECKS = 0');
    try {
      for (const { name } of tables) {
        await queryRunner.query(
          `ALTER TABLE \`${name}\` CONVERT TO CHARACTER SET ${CHARSET} COLLATE ${COLLATION}`,
        );
      }
    } finally {
      await queryRunner.query('SET FOREIGN_KEY_CHECKS = 1');
    }
  }

  // One collation is the point; there is no meaningful way back to a mix, and
  // 0900 would not exist on every server. Left as a deliberate no-op.
  public async down(): Promise<void> {}
}
