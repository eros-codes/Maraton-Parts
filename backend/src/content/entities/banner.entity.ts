import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

// One slide of the hero slider on the home page.
@Entity({ name: 'banners' })
@Index('IDX_banners_active_order', ['is_active', 'sort_order'])
export class Banner {
  @PrimaryGeneratedColumn()
  id!: number;

  // The small line above the title ("اصل ایتالیا").
  @Column({ type: 'varchar', length: 60, nullable: true })
  eyebrow!: string | null;

  @Column({ type: 'varchar', length: 80 })
  title!: string;

  @Column({ type: 'varchar', length: 200, nullable: true })
  subtitle!: string | null;

  // The button; no label, no button.
  @Column({ type: 'varchar', length: 40, nullable: true })
  cta_label!: string | null;

  @Column({ type: 'varchar', length: 300, nullable: true })
  link!: string | null;

  // An uploaded picture (an API /uploads URL), or a file the storefront
  // ships in public/banners ("/banners/x.webp"). None: the slide borrows a
  // best seller's photo.
  @Column({ type: 'varchar', length: 500, nullable: true })
  image_url!: string | null;

  // The storage key of an uploaded picture, to delete it when replaced.
  @Column({ type: 'varchar', length: 255, nullable: true, select: false })
  image_key!: string | null;

  @Column({ type: 'varchar', length: 20, default: 'cream' })
  tint!: string;

  @Column({ type: 'int', default: 0 })
  sort_order!: number;

  @Column({ type: 'boolean', default: true })
  is_active!: boolean;

  @CreateDateColumn()
  created_at!: Date;

  @UpdateDateColumn()
  updated_at!: Date;
}
