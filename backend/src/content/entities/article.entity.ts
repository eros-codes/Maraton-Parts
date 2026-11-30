import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinTable,
  ManyToMany,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { Category } from '../../categories/entities/category.entity';
import { Product } from '../../products/entities/product.entity';

export enum ArticleKind {
  Pdf = 'pdf',
  Link = 'link',
}

// An article: a PDF the shop uploaded, or a link to a page elsewhere.
// Shown in the shelf on the home page, and in the footer when flagged.
@Entity({ name: 'articles' })
@Index('IDX_articles_active_order', ['is_active', 'sort_order'])
export class Article {
  @PrimaryGeneratedColumn()
  id!: number;

  @Column({ type: 'varchar', length: 120 })
  title!: string;

  @Column({ type: 'varchar', length: 250, nullable: true })
  summary!: string | null;

  @Column({ type: 'enum', enum: ArticleKind, default: ArticleKind.Link })
  kind!: ArticleKind;

  // The PDF's address (an API /uploads URL, or a file the storefront ships
  // in public/articles), or the outside page. A PDF article with no file
  // yet has none, and is not shown.
  @Column({ type: 'varchar', length: 500, nullable: true })
  url!: string | null;

  // The storage key of an uploaded PDF, to delete it when replaced.
  @Column({ type: 'varchar', length: 255, nullable: true, select: false })
  file_key!: string | null;

  @Column({ type: 'boolean', default: true })
  show_in_footer!: boolean;

  // Where it is shown as "related reading" on a product page: under every
  // product in these categories (or any category below them), and under
  // these products themselves.
  @ManyToMany(() => Category)
  @JoinTable({
    name: 'article_categories',
    joinColumn: { name: 'article_id', referencedColumnName: 'id' },
    inverseJoinColumn: { name: 'category_id', referencedColumnName: 'id' },
  })
  categories!: Category[];

  @ManyToMany(() => Product)
  @JoinTable({
    name: 'article_products',
    joinColumn: { name: 'article_id', referencedColumnName: 'id' },
    inverseJoinColumn: { name: 'product_id', referencedColumnName: 'id' },
  })
  products!: Product[];

  @Column({ type: 'int', default: 0 })
  sort_order!: number;

  @Column({ type: 'boolean', default: true })
  is_active!: boolean;

  @CreateDateColumn()
  created_at!: Date;

  @UpdateDateColumn()
  updated_at!: Date;
}
