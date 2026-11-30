import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { SeoPage } from './entities/seo-page.entity';
import { SeoService } from './seo.service';
import { SeoController } from './seo.controller';
import { Product } from '../products/entities/product.entity';
import { Category } from '../categories/entities/category.entity';

// Basic SEO: page titles and descriptions set in the panel, the sitemap
// and robots.txt.
@Module({
  imports: [TypeOrmModule.forFeature([SeoPage, Product, Category])],
  controllers: [SeoController],
  providers: [SeoService],
})
export class SeoModule {}
