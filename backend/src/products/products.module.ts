import { StockAlert } from './entities/stock-alert.entity';
import { StockAlertsService } from './stock-alerts/stock-alerts.service';
import { SmsModule } from '../sms/sms.module';
import { Module } from '@nestjs/common';
import { ProductsService } from './products.service';
import { ProductsController } from './products.controller';
import { Product } from './entities/product.entity';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Category } from '../categories/entities/category.entity';
import { BookmarkProduct } from './entities/product-bookmark.entity';
import { ProductImage } from './entities/product-image.entity';
import { AttributesModule } from '../attributes/attributes.module';
import { UsersModule } from '../users/users.module';
import { CategoriesModule } from '../categories/categories.module';
import { ProductImageProcessor } from './images/product-image-processor';

@Module({
  imports: [
    AttributesModule,
    TypeOrmModule.forFeature([
      Product,
      Category,
      BookmarkProduct,
      ProductImage,
      StockAlert,
    ]),
    SmsModule,
    UsersModule,
    CategoriesModule,
  ],
  controllers: [ProductsController],
  providers: [ProductsService, ProductImageProcessor, StockAlertsService],
  exports: [ProductsService, StockAlertsService],
})
export class ProductsModule {}
