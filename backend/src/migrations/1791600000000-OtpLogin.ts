// Signing in with a one-time SMS code (no password): a third OTP purpose.
import { MigrationInterface, QueryRunner } from 'typeorm';

export class OtpLogin1791600000000 implements MigrationInterface {
  name = 'OtpLogin1791600000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      "ALTER TABLE `otp_verifications` MODIFY `purpose` enum('register','password_reset','login') NOT NULL DEFAULT 'register'",
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      "DELETE FROM `otp_verifications` WHERE `purpose` = 'login'",
    );
    await queryRunner.query(
      "ALTER TABLE `otp_verifications` MODIFY `purpose` enum('register','password_reset') NOT NULL DEFAULT 'register'",
    );
  }
}
