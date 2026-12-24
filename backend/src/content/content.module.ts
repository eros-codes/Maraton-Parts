import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Banner } from './entities/banner.entity';
import { Article } from './entities/article.entity';
import { BannersService } from './banners.service';
import { ArticlesService } from './articles.service';
import {
  ArticlesController,
  BannersController,
  SiteSettingsController,
} from './content.controllers';
import { SiteSetting } from './entities/site-setting.entity';
import { SiteSettingsService } from './site-settings.service';
import { ProductImageProcessor } from '../products/images/product-image-processor';

// What the panel edits on the storefront: the hero slider's banners and
// the articles (home-page shelf and footer).
@Module({
  imports: [TypeOrmModule.forFeature([Banner, Article, SiteSetting])],
  controllers: [BannersController, ArticlesController, SiteSettingsController],
  providers: [
    BannersService,
    ArticlesService,
    SiteSettingsService,
    ProductImageProcessor,
  ],
  exports: [BannersService, ArticlesService, SiteSettingsService],
})
export class ContentModule {}
