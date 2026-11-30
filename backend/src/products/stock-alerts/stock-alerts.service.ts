import {
  HttpStatus,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { InjectRepository } from '@nestjs/typeorm';
import { IsNull, Repository } from 'typeorm';
import { StockAlert } from '../entities/stock-alert.entity';
import { Product } from '../entities/product.entity';
import { SmsService } from '../../sms/sms.service';
import { AppError } from '../../common/errors/app-error';
import { ErrorCodes } from '../../common/errors/error-codes';

// How many SMS one pass sends at most. A product everyone waited for comes
// back in one go anyway: the next pass, five minutes later, sends the rest.
const BATCH = 200;

// "Tell me when it is back in stock".
//
// A signed-in customer asks on an out-of-stock product's page (signed in,
// so the SMS goes to a number someone proved is theirs - nobody can make
// the shop text a stranger). When the product has stock again and is
// on sale, each waiting customer gets one SMS: right away when the panel
// saves the new stock, and in any case within five minutes by the
// scheduled pass, which also catches stock that comes back any other way
// (a cancelled order, a return put back on the shelf).
@Injectable()
export class StockAlertsService {
  private readonly logger = new Logger(StockAlertsService.name);
  private running = false;

  constructor(
    @InjectRepository(StockAlert)
    private readonly alerts: Repository<StockAlert>,
    @InjectRepository(Product)
    private readonly products: Repository<Product>,
    private readonly sms: SmsService,
  ) {}

  async status(
    productId: number,
    userId: number,
  ): Promise<{ subscribed: boolean }> {
    const alert = await this.alerts.findOneBy({
      product_id: productId,
      user_id: userId,
      notified_at: IsNull(),
    });
    return { subscribed: !!alert };
  }

  async subscribe(
    productId: number,
    userId: number,
  ): Promise<{ subscribed: true }> {
    const product = await this.products.findOneBy({
      id: productId,
      is_published: true,
    });
    if (!product)
      throw new NotFoundException(`Could not find product ${productId}`);
    if (Number(product.stock) > 0) {
      throw new AppError(
        ErrorCodes.PRODUCT_IN_STOCK,
        'This product is in stock - it can be ordered right now',
        HttpStatus.CONFLICT,
      );
    }
    // Asking again after an earlier SMS starts a new wait.
    await this.alerts.upsert(
      {
        product_id: productId,
        user_id: userId,
        notified_at: null,
        created_at: new Date(),
      },
      ['product_id', 'user_id'],
    );
    return { subscribed: true };
  }

  async unsubscribe(
    productId: number,
    userId: number,
  ): Promise<{ subscribed: false }> {
    await this.alerts.delete({
      product_id: productId,
      user_id: userId,
      notified_at: IsNull(),
    });
    return { subscribed: false };
  }

  // For the panel: how many customers are waiting for each product.
  async waitingCounts(productIds: number[]): Promise<Record<number, number>> {
    if (!productIds.length) return {};
    const rows = await this.alerts
      .createQueryBuilder('alert')
      .select('alert.product_id', 'productId')
      .addSelect('COUNT(*)', 'count')
      .where('alert.notified_at IS NULL')
      .andWhere('alert.product_id IN (:...productIds)', { productIds })
      .groupBy('alert.product_id')
      .getRawMany<{ productId: number; count: string }>();
    return Object.fromEntries(
      rows.map((row) => [Number(row.productId), Number(row.count)]),
    );
  }

  @Cron(CronExpression.EVERY_5_MINUTES)
  async scheduledPass(): Promise<void> {
    await this.dispatch();
  }

  // Sends the SMS for every waiting customer whose product is back on sale
  // (only `productIds` when given). Returns how many went out. Each row is
  // claimed with a conditional UPDATE before its SMS, so two passes at the
  // same moment (the panel's save and the schedule) never text anyone twice.
  async dispatch(productIds?: number[]): Promise<number> {
    // Nothing can be sent (production without the template): leave every
    // request waiting until it is configured, rather than churn through
    // them every five minutes.
    if (!this.sms.canSendRestock) return 0;
    const scheduled = !productIds;
    if (scheduled) {
      if (this.running) return 0;
      this.running = true;
    }
    try {
      const query = this.alerts
        .createQueryBuilder('alert')
        .innerJoin('alert.product', 'product')
        .innerJoin('alert.user', 'user')
        .select([
          'alert.id AS id',
          'product.title AS title',
          'user.mobile AS mobile',
        ])
        .where('alert.notified_at IS NULL')
        .andWhere('product.stock > 0')
        .andWhere('product.is_published = 1')
        .andWhere('product.deleted_at IS NULL')
        .orderBy('alert.id', 'ASC')
        .limit(BATCH);
      if (productIds?.length)
        query.andWhere('alert.product_id IN (:...productIds)', { productIds });
      const due = await query.getRawMany<{
        id: number;
        title: string;
        mobile: string;
      }>();

      let sent = 0;
      for (const alert of due) {
        const claimed = await this.alerts.update(
          { id: alert.id, notified_at: IsNull() },
          { notified_at: new Date() },
        );
        if (!claimed.affected) continue;
        const delivered = await this.sms.sendRestock(alert.mobile, alert.title);
        if (delivered) {
          sent += 1;
        } else {
          // Not sent (sms.ir down, template missing): put it back, so the
          // next pass tries again rather than the customer never hearing.
          await this.alerts.update({ id: alert.id }, { notified_at: null });
        }
      }
      if (sent) this.logger.log(`Sent ${sent} back-in-stock SMS`);
      return sent;
    } catch (error) {
      this.logger.error(`Back-in-stock pass failed: ${String(error)}`);
      return 0;
    } finally {
      if (scheduled) this.running = false;
    }
  }
}
