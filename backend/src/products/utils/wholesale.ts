import { EntityManager, In } from 'typeorm';
import { Product } from '../entities/product.entity';
import { User } from '../../users/entities/user.entity';
import { PartnerStatus } from '../../users/enums/partner-status.enum';

// A product's wholesale terms: the unit price, and how many of it one
// order has to hold before that price applies.
export interface WholesaleTerms {
  price: number;
  minQty: number;
}

export async function isApprovedPartner(
  manager: EntityManager,
  userId: number,
): Promise<boolean> {
  const user = await manager.getRepository(User).findOne({
    where: { id: userId },
    select: { id: true, partner_status: true },
  });
  return user?.partner_status === PartnerStatus.Approved;
}

// The terms of every listed product that has a wholesale price. Deleted
// products are included: an order being edited may still hold one.
export async function wholesaleTermsOf(
  manager: EntityManager,
  productIds: number[],
): Promise<Map<number, WholesaleTerms>> {
  const terms = new Map<number, WholesaleTerms>();
  const ids = [...new Set(productIds)];
  if (!ids.length) return terms;
  const rows = await manager.getRepository(Product).find({
    where: { id: In(ids) },
    select: { id: true, wholesale_price: true, wholesale_min_qty: true },
    withDeleted: true,
  });
  for (const row of rows) {
    if (row.wholesale_price === null || row.wholesale_price === undefined) {
      continue;
    }
    terms.set(row.id, {
      price: Number(row.wholesale_price),
      minQty: Math.max(1, Number(row.wholesale_min_qty ?? 1)),
    });
  }
  return terms;
}

// The terms that apply to this buyer: none unless they are an approved
// partner.
export async function wholesaleTermsForBuyer(
  manager: EntityManager,
  userId: number | undefined,
  productIds: number[],
): Promise<Map<number, WholesaleTerms>> {
  if (!userId || !(await isApprovedPartner(manager, userId))) return new Map();
  return wholesaleTermsOf(manager, productIds);
}

// How many of each product the order holds in all. A product listed on
// two lines counts once, with both quantities.
export function quantitiesByProduct(
  items: Array<{ productId: number; quantity: number }>,
): Map<number, number> {
  const totals = new Map<number, number>();
  for (const item of items) {
    totals.set(
      item.productId,
      (totals.get(item.productId) ?? 0) + item.quantity,
    );
  }
  return totals;
}

// What one unit costs this buyer. The wholesale price applies once the
// order holds enough of the product, and never makes it dearer than the
// shop's own price at the time (a sale can go below it).
export function unitPriceFor(
  product: Product,
  orderedQuantity: number,
  terms: WholesaleTerms | undefined,
  at: Date = new Date(),
): number {
  const retail = product.effectivePrice(at);
  if (!terms || orderedQuantity < terms.minQty) return retail;
  return Math.min(retail, terms.price);
}
