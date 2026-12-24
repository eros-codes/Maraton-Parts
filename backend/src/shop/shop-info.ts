import { ConfigService } from '@nestjs/config';
import { returnWindowDays } from '../returns/return-window';
import { DEFAULT_PAYMENT_WINDOW_MINUTES } from '../common/constants/money';
import type { SocialLinks } from '../content/site-settings.service';

const DEFAULT_COD_MAX_AMOUNT = 20_000_000;

// What the storefront states about the shop, from the settings the API
// actually enforces - the return window used to be written into the pages
// as "7 days" whatever RETURN_WINDOW_DAYS said - and the business details
// its legal and contact pages show. Those are optional: an empty one is
// null, and the page leaves that line out rather than inventing it.
//
// Used by GET /shop/info and by the server-rendered pages (seo/), so the two
// can never disagree.
export function buildShopInfo(config: ConfigService, social: SocialLinks) {
  const text = (key: string): string | null =>
    config.get<string>(key)?.trim() || null;
  const number = (key: string, fallback: number): number => {
    const value = Number(config.get<string | number>(key));
    return Number.isFinite(value) ? value : fallback;
  };
  const enamadId = text('ENAMAD_ID');
  const enamadCode = text('ENAMAD_CODE');

  return {
    returnWindowDays: returnWindowDays(config),
    paymentWindowMinutes: number(
      'PAYMENT_WINDOW_MINUTES',
      DEFAULT_PAYMENT_WINDOW_MINUTES,
    ),
    taxRatePercent: number('TAX_RATE_PERCENT', 0),
    codMaxAmount: number('COD_MAX_AMOUNT', DEFAULT_COD_MAX_AMOUNT),
    business: {
      legalName: text('SHOP_LEGAL_NAME'),
      phone: text('SHOP_PHONE'),
      email: text('SHOP_EMAIL'),
      address: text('SHOP_ADDRESS'),
      supportHours: text('SHOP_SUPPORT_HOURS'),
      // Set in the panel; .env is the fallback.
      instagramUrl: social.instagramUrl,
      telegramUrl: social.telegramUrl,
      // The trust seal needs both halves; one without the other is
      // as good as none.
      enamad:
        enamadId && enamadCode ? { id: enamadId, code: enamadCode } : null,
    },
  };
}

export type ShopInfo = ReturnType<typeof buildShopInfo>;
