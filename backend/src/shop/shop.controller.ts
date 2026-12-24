import {
  Controller,
  Get,
  NotFoundException,
  Param,
  Req,
  Res,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiTags } from '@nestjs/swagger';
import { Request, Response } from 'express';
import { ProductsService } from '../products/products.service';
import { Product } from '../products/entities/product.entity';
import { buildShopInfo } from './shop-info';
import { renderLinkPreview, summarise } from './link-preview';
import { SiteSettingsService } from '../content/site-settings.service';

const SITE_NAME = 'ماراتون پارتز';

@ApiTags('Shop')
@Controller()
export class ShopController {
  constructor(
    private readonly productsService: ProductsService,
    private readonly configService: ConfigService,
    private readonly siteSettings: SiteSettingsService,
  ) {}

  // See shop-info.ts.
  @Get('shop/info')
  async info() {
    return {
      data: buildShopInfo(
        this.configService,
        await this.siteSettings.socialLinks(),
      ),
      message: 'Shop info',
    };
  }

  // See link-preview.ts. Answers with HTML, not the JSON envelope, so it
  // writes the response itself.
  @Get('share/product/:key')
  async productPreview(
    @Param('key') key: string,
    @Req() request: Request,
    @Res() response: Response,
  ) {
    const site = this.siteUrl(request);
    let product: Product | null = null;
    try {
      product = /^\d+$/.test(key)
        ? await this.productsService.findOne(Number(key))
        : await this.productsService.findBySlug(key);
    } catch (error) {
      if (!(error instanceof NotFoundException)) throw error;
    }

    if (!product) {
      response
        .status(404)
        .type('html')
        .send(
          renderLinkPreview({
            siteName: SITE_NAME,
            title: 'کالا پیدا نشد',
            description: 'فروشگاه ماراتون پارتز — تسمه تایم و بلبرینگ',
            pageUrl: site,
          }),
        );
      return;
    }

    const price = this.priceLine(product);
    response
      .status(200)
      .type('html')
      // Crawlers ask again for every share; a short cache spares the API.
      .setHeader('Cache-Control', 'public, max-age=600')
      .send(
        renderLinkPreview({
          siteName: SITE_NAME,
          title: product.meta_title || product.title,
          description: [
            price,
            product.meta_description || summarise(product.description),
          ]
            .filter(Boolean)
            .join(' — '),
          pageUrl: `${site}/product/${encodeURIComponent(product.slug)}`,
          imageUrl: this.absolute(product.images?.[0]?.url, site),
        }),
      );
  }

  private priceLine(product: Product): string {
    return `${product.effectivePrice().toLocaleString('fa-IR')} تومان`;
  }

  private siteUrl(request: Request): string {
    const configured = this.configService.get<string>('FRONTEND_URL');
    if (configured) return configured.replace(/\/+$/, '');
    return `${request.protocol}://${request.get('host') ?? 'localhost'}`;
  }

  private absolute(url: string | undefined, site: string): string | null {
    if (!url) return null;
    if (/^https?:\/\//.test(url)) return url;
    return `${site}${url.startsWith('/') ? '' : '/'}${url}`;
  }
}
