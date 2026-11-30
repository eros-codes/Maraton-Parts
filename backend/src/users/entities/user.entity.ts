import {
  Column,
  CreateDateColumn,
  DeleteDateColumn,
  Entity,
  Index,
  OneToMany,
  OneToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import userRoleEnum from '../enums/userRoleEnum';
import { PartnerStatus } from '../enums/partner-status.enum';
import { Address } from '../../address/entities/address.entity';
import { Ticket } from '../../tickets/entities/ticket.entity';
import { BookmarkProduct } from '../../products/entities/product-bookmark.entity';
import { Order } from '../../orders/entities/order.entity';
import { Comment } from '../../comments/entities/comment.entity';
import { BasketItem } from './basket-item.entity';
import { Wallet } from '../../wallets/entities/wallet.entity';

@Entity({ name: 'users' })
export class User {
  @PrimaryGeneratedColumn()
  id!: number;

  @Column({ nullable: true })
  display_name!: string;

  @Column({ unique: true })
  mobile!: string;

  @Column({ select: false })
  password!: string;

  @Column({
    type: 'enum',
    enum: userRoleEnum,
    default: userRoleEnum.NormalUser,
  })
  role!: userRoleEnum;

  // Partner (wholesale buyer): approved partners see and pay a product's
  // wholesale price. The customer applies with the name of their shop or
  // garage; the admin decides.
  @Index('IDX_users_partner_status')
  @Column({
    type: 'enum',
    enum: PartnerStatus,
    default: PartnerStatus.None,
  })
  partner_status!: PartnerStatus;

  @Column({ type: 'varchar', length: 120, nullable: true })
  partner_business_name!: string | null;

  // What the customer wrote with the request.
  @Column({ type: 'varchar', length: 500, nullable: true })
  partner_note!: string | null;

  // What the admin wrote back, shown to the customer (a rejection reason).
  @Column({ type: 'varchar', length: 300, nullable: true })
  partner_review_note!: string | null;

  @Column({ type: 'datetime', nullable: true })
  partner_requested_at!: Date | null;

  @Column({ type: 'datetime', nullable: true })
  partner_reviewed_at!: Date | null;

  @OneToMany(() => Address, (address) => address.user)
  addresses!: Address[];

  @OneToMany(() => Ticket, (ticket) => ticket.user)
  tickets!: Ticket[];

  @OneToMany(() => Comment, (comment) => comment.user)
  comments!: Comment[];

  @OneToMany(() => BookmarkProduct, (b) => b.user)
  bookmarks!: BookmarkProduct[];

  @OneToMany(() => Order, (o) => o.user)
  orders!: Order[];

  @OneToMany(() => BasketItem, (basketItem) => basketItem.user)
  basket_items!: BasketItem[];

  @OneToOne(() => Wallet, (wallet) => wallet.user)
  wallet?: Wallet;

  // Tokens issued before this instant are refused. Set whenever the
  // password changes; see the JWT strategy for how it is checked.
  @Column({
    type: 'datetime',
    precision: 3,
    nullable: true,
    select: false,
  })
  tokens_valid_after?: Date | null;

  @CreateDateColumn()
  createdAt!: Date;

  @UpdateDateColumn()
  updatedAt!: Date;

  @DeleteDateColumn()
  deletedAt?: Date;
}
