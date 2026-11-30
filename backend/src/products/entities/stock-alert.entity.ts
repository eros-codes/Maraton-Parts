import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  Unique,
} from 'typeorm';
import { Product } from './product.entity';
import { User } from '../../users/entities/user.entity';

// "Tell me when it is back": a signed-in customer waiting for an
// out-of-stock product. One row per (product, customer); once the SMS has
// gone, `notified_at` is set and the row stays as a record until the
// customer asks again (which clears it).
@Entity('stock_alerts')
@Unique('UQ_stock_alert_product_user', ['product_id', 'user_id'])
@Index('IDX_stock_alert_pending', ['notified_at', 'product_id'])
export class StockAlert {
  @PrimaryGeneratedColumn()
  id!: number;

  @Column({ type: 'int' })
  product_id!: number;

  @ManyToOne(() => Product, { onDelete: 'CASCADE' })
  @JoinColumn({
    name: 'product_id',
    foreignKeyConstraintName: 'FK_stock_alert_product',
  })
  product?: Product;

  @Column({ type: 'int' })
  user_id!: number;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({
    name: 'user_id',
    foreignKeyConstraintName: 'FK_stock_alert_user',
  })
  user?: User;

  @CreateDateColumn()
  created_at!: Date;

  @Column({ type: 'datetime', nullable: true })
  notified_at!: Date | null;
}
