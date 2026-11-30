import { Column, Entity, PrimaryColumn, UpdateDateColumn } from 'typeorm';

// The search-result title and description of one fixed storefront page
// (see seo-pages.ts). An empty value means "use the page's own".
@Entity('seo_pages')
export class SeoPage {
  @PrimaryColumn({ type: 'varchar', length: 40 })
  key!: string;

  @Column({ type: 'varchar', length: 70, nullable: true })
  title!: string | null;

  @Column({ type: 'varchar', length: 170, nullable: true })
  description!: string | null;

  @UpdateDateColumn()
  updated_at!: Date;
}
