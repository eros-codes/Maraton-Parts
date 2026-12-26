import { INestApplication } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { bootApp } from './shop-helpers';

// The database must speak one collation. Two tables with different ones look
// fine until a query compares a string column of each - cleaning the demo
// data was the first to hit it - and MySQL 8 then refuses with "Illegal mix
// of collations". A new table created without a stated collation takes the
// server's default (utf8mb4_0900_ai_ci on MySQL 8) and brings the mix back,
// so this guards every table, not just today's.
const EXPECTED = 'utf8mb4_unicode_ci';

describe('Database collation (e2e)', () => {
  let app: INestApplication;
  let dataSource: DataSource;

  beforeAll(async () => {
    app = await bootApp();
    dataSource = app.get(DataSource);
  });

  afterAll(async () => {
    await app.close();
  });

  it('gives every table the same collation', async () => {
    const db = await dataSource.query<Array<{ db: string }>>(
      'SELECT DATABASE() AS db',
    );
    const tables = await dataSource.query<
      Array<{ name: string; collation: string }>
    >(
      `SELECT table_name AS name, table_collation AS collation
       FROM information_schema.tables
       WHERE table_schema = ? AND table_type = 'BASE TABLE'
       ORDER BY table_name`,
      [db[0].db],
    );

    expect(tables.length).toBeGreaterThan(0);
    const odd = tables.filter((t) => t.collation !== EXPECTED);
    expect(odd).toEqual([]);
  });

  it('gives the database itself that default, so new tables inherit it', async () => {
    const rows = await dataSource.query<Array<{ collation: string }>>(
      `SELECT default_collation_name AS collation
       FROM information_schema.schemata WHERE schema_name = DATABASE()`,
    );
    expect(rows[0].collation).toBe(EXPECTED);
  });
});
