import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { SeoPage } from './entities/seo-page.entity';
import { SeoService } from './seo.service';
import { SeoController } from './seo.controller';
import { Product } from '../products/entities/product.entity';
import { Category } from '../categories/entities/category.entity';
import { ProductsModule } from '../products/products.module';
import { CategoriesModule } from '../categories/categories.module';
import { BrandsModule } from '../brands/brands.module';
import { ContentModule } from '../content/content.module';
import { StorefrontPageService } from './storefront-page.service';
import { StorefrontTemplate } from './storefront-template';

// SEO: page titles and descriptions set in the panel, the sitemap,
// robots.txt, and the storefront's pages with their <head> filled in.
@Module({
  imports: [
    TypeOrmModule.forFeature([SeoPage, Product, Category]),
    ProductsModule,
    CategoriesModule,
    BrandsModule,
    ContentModule,
  ],
  controllers: [SeoController],
  providers: [SeoService, StorefrontPageService, StorefrontTemplate],
})
export class SeoModule {}
