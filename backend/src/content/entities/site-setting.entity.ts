import { Column, Entity, PrimaryColumn, UpdateDateColumn } from 'typeorm';

// A setting the panel edits on the storefront (the shop's Instagram and
// Telegram pages). A row overrides the server's .env value of the same
// setting; an empty value means "none", even if .env has one.
@Entity({ name: 'site_settings' })
export class SiteSetting {
  @PrimaryColumn({ type: 'varchar', length: 60 })
  key!: string;

  @Column({ type: 'varchar', length: 500, nullable: true })
  value!: string | null;

  @UpdateDateColumn()
  updated_at!: Date;
}
