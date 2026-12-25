// Product descriptions held 255 characters; the shop's own text for a timing
// belt is longer than that.
import { MigrationInterface, QueryRunner } from 'typeorm';

export class LongerDescriptions1792400000000 implements MigrationInterface {
  name = 'LongerDescriptions1792400000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      'ALTER TABLE `products` MODIFY `description` varchar(2000) NOT NULL',
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      'UPDATE `products` SET `description` = LEFT(`description`, 255) WHERE CHAR_LENGTH(`description`) > 255',
    );
    await queryRunner.query(
      'ALTER TABLE `products` MODIFY `description` varchar(255) NOT NULL',
    );
  }
}
