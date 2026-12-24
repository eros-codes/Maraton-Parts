import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Delete,
  Query,
  HttpCode,
  HttpStatus,
  UseGuards,
  UseInterceptors,
  UploadedFile,
  UploadedFiles,
  ForbiddenException,
  UnauthorizedException,
} from '@nestjs/common';
import { FileInterceptor, FilesInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import { ProductsService } from './products.service';
import { CreateProductDto } from './dto/create-product.dto';
import { UpdateProductDto } from './dto/update-product.dto';
import { CreateBookmarkDto } from './dto/create-bookmark.dto';
import { MergeBasketDto } from './dto/merge-basket.dto';
import { BasketItemDto } from './dto/basket-item.dto';
import { FilterProductDto } from './dto/filter-product.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { OptionalJwtAuthGuard } from '../auth/guards/optional-jwt-auth.guard';
import { ProductViewQueryDto } from './dto/product-view-query.dto';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import userRoleEnum from '../users/enums/userRoleEnum';
import {
  CurrentUser,
  CurrentUserPayload,
} from '../auth/decorators/current-user.decorator';
import { ParseIdPipe } from '../common/pipes/parse-id.pipe';
import { CatalogCache } from '../common/cache/catalog-cache.interceptor';
import { CatalogCacheScope } from '../common/cache/catalog-cache.service';
import {
  MAX_IMAGE_SIZE_BYTES,
  MAX_IMAGES_PER_UPLOAD,
  ProductImagesPipe,
  ValidatedImage,
} from './pipes/product-images.pipe';
import {
  MAX_VIDEO_SIZE_BYTES,
  ProductVideoPipe,
  ValidatedVideo,
} from './pipes/product-video.pipe';
import { ApiTags } from '@nestjs/swagger';
import { StockAlertsService } from './stock-alerts/stock-alerts.service';
import { UsersService } from '../users/users.service';
import { ErrorCodes } from '../common/errors/error-codes';

// Unpublished products are the admin's work in progress. They are served
// only on an explicit ?includeDrafts=true from a signed-in admin; anyone
// else asking is told so (401 lets the panel refresh an expired token
// rather than quietly getting a list with the drafts missing).
function draftsAllowed(
  flag: string | undefined,
  user: CurrentUserPayload | null,
): boolean {
  if (flag !== 'true') return false;
  if (!user) {
    throw new UnauthorizedException(
      'Sign in as an admin to see unpublished products',
    );
  }
  if (user.role !== userRoleEnum.AdminUser) {
    throw new ForbiddenException('Only an admin can see unpublished products');
  }
  return true;
}

@ApiTags('Products')
@Controller('products')
export class ProductsController {
  constructor(
    private readonly productsService: ProductsService,
    private readonly stockAlerts: StockAlertsService,
    private readonly usersService: UsersService,
  ) {}

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(userRoleEnum.AdminUser)
  @Post()
  async create(@Body() createProductDto: CreateProductDto) {
    const newProduct = await this.productsService.create(createProductDto);
    return { data: newProduct, message: 'Product Created Successfully' };
  }

  @UseGuards(OptionalJwtAuthGuard)
  @CatalogCache(CatalogCacheScope.Products)
  @Get()
  async findAll(
    @Query() query: FilterProductDto,
    @CurrentUser() currentUser: CurrentUserPayload | null,
  ) {
    const products = await this.productsService.findAll(query, {
      includeDrafts: draftsAllowed(query.includeDrafts, currentUser),
    });
    return { data: products, message: 'Products Found' };
  }

  // The filter panel: every filterable value with the number of
  // products that would remain if the shopper picked it too. Cached like
  // the listing it sits beside - it is the heaviest read in the shop.
  @CatalogCache(CatalogCacheScope.Products)
  @Get('facets')
  async facets(@Query() query: FilterProductDto) {
    const facets = await this.productsService.facets(query);
    return { data: facets, message: 'Facets Found' };
  }

  @UseGuards(OptionalJwtAuthGuard)
  @CatalogCache(CatalogCacheScope.Products)
  @Get('slug/:slug')
  async findBySlug(
    @Param('slug') slug: string,
    @Query() query: ProductViewQueryDto,
    @CurrentUser() currentUser: CurrentUserPayload | null,
  ) {
    const product = await this.productsService.findBySlug(slug, {
      includeDrafts: draftsAllowed(query.includeDrafts, currentUser),
    });
    return { data: product, message: 'Product Found' };
  }

  // Wholesale terms, for an approved partner or the panel - never part of
  // the (public, cached) catalogue. ?ids=1,2,3, at most 100.
  @UseGuards(JwtAuthGuard)
  @Get('wholesale-prices')
  async wholesalePrices(
    @Query('ids') ids: string | undefined,
    @CurrentUser() currentUser: CurrentUserPayload,
  ) {
    const isAdmin = currentUser.role === userRoleEnum.AdminUser;
    if (
      !isAdmin &&
      !(await this.usersService.isApprovedPartner(currentUser.userId))
    ) {
      throw new ForbiddenException({
        message: 'Wholesale prices are for approved partners',
        code: ErrorCodes.NOT_A_PARTNER,
      });
    }
    const parsed = [
      ...new Set(
        (ids ?? '')
          .split(',')
          .map((part) => Number(part.trim()))
          .filter(
            (id) => Number.isInteger(id) && id > 0 && id <= 2_147_483_647,
          ),
      ),
    ].slice(0, 100);
    const prices = await this.productsService.wholesalePrices(parsed, {
      includeDrafts: isAdmin,
    });
    return { data: prices, message: 'Wholesale prices' };
  }

  // "You might also like", from the same categories and brand.
  // Declared above @Get(':id') on purpose: Nest matches routes in order, so
  // a literal segment registered after the wildcard is read as an id.
  @UseGuards(JwtAuthGuard)
  @Get('bookmark')
  async listBookmarks(@CurrentUser() currentUser: CurrentUserPayload) {
    const productIds = await this.productsService.listBookmarkedProductIds(
      currentUser.userId,
    );
    return { data: { productIds }, message: 'Bookmarks fetched successfully' };
  }

  @Get(':id/related')
  async related(
    @Param('id', ParseIdPipe) id: number,
    @Query('limit') limit?: string,
  ) {
    const parsed = Number(limit);
    const products = await this.productsService.related(
      id,
      Number.isInteger(parsed) && parsed > 0 ? Math.min(parsed, 24) : 8,
    );
    return { data: products, message: 'Related Products Found' };
  }

  @UseGuards(OptionalJwtAuthGuard)
  @CatalogCache(CatalogCacheScope.Products)
  @Get(':id')
  async findOne(
    @Param('id', ParseIdPipe) id: number,
    @Query() query: ProductViewQueryDto,
    @CurrentUser() currentUser: CurrentUserPayload | null,
  ) {
    const product = await this.productsService.findOne(id, {
      includeDrafts: draftsAllowed(query.includeDrafts, currentUser),
    });
    return { data: product, message: 'Product Found' };
  }

  // "Tell me when it is back": whether the signed-in customer is waiting
  // for this product, and asking / no longer asking.
  @UseGuards(JwtAuthGuard)
  @Get(':id/stock-alert')
  async stockAlertStatus(
    @Param('id', ParseIdPipe) id: number,
    @CurrentUser() currentUser: CurrentUserPayload,
  ) {
    return {
      data: await this.stockAlerts.status(id, currentUser.userId),
      message: 'Back-in-stock alert status',
    };
  }

  @UseGuards(JwtAuthGuard)
  @Post(':id/stock-alert')
  async subscribeStockAlert(
    @Param('id', ParseIdPipe) id: number,
    @CurrentUser() currentUser: CurrentUserPayload,
  ) {
    return {
      data: await this.stockAlerts.subscribe(id, currentUser.userId),
      message: 'You will get an SMS when it is back in stock',
    };
  }

  @UseGuards(JwtAuthGuard)
  @Delete(':id/stock-alert')
  async unsubscribeStockAlert(
    @Param('id', ParseIdPipe) id: number,
    @CurrentUser() currentUser: CurrentUserPayload,
  ) {
    return {
      data: await this.stockAlerts.unsubscribe(id, currentUser.userId),
      message: 'Back-in-stock alert removed',
    };
  }

  // For the panel: customers waiting for each product (?ids=1,2,3).
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(userRoleEnum.AdminUser)
  @Get('stock-alerts/waiting')
  async stockAlertsWaiting(@Query('ids') ids?: string) {
    const productIds = (ids ?? '')
      .split(',')
      .map(Number)
      .filter((id) => Number.isInteger(id) && id > 0)
      .slice(0, 200);
    return {
      data: await this.stockAlerts.waitingCounts(productIds),
      message: 'Customers waiting per product',
    };
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(userRoleEnum.AdminUser)
  @Patch(':id')
  async update(
    @Param('id', ParseIdPipe) id: number,
    @Body() updateProductDto: UpdateProductDto,
    @CurrentUser() currentUser: CurrentUserPayload,
  ) {
    const updated = await this.productsService.update(id, updateProductDto, {
      userId: currentUser.userId,
      label: currentUser.mobile ?? null,
    });
    // Back in stock (or back on sale): tell whoever was waiting now, not
    // at the next scheduled pass.
    if (Number(updated.stock) > 0 && updated.is_published) {
      void this.stockAlerts.dispatch([id]);
    }
    return { data: updated, message: 'Product Updated Successfully' };
  }

  @UseGuards(JwtAuthGuard)
  @Get('basket/:userId')
  async getUserBasket(
    @Param('userId', ParseIdPipe) userId: number,
    @CurrentUser() currentUser: CurrentUserPayload,
  ) {
    const isOwner = userId === currentUser.userId;
    const isAdmin = currentUser.role === userRoleEnum.AdminUser;
    if (!isOwner && !isAdmin) {
      throw new ForbiddenException('You can only view your own basket');
    }
    const basket = await this.productsService.getUserBasket(userId);
    return { data: basket, message: 'Basket found' };
  }

  @UseGuards(JwtAuthGuard)
  @Delete('basket')
  async removeItemFromBasket(
    @Body() dto: BasketItemDto,
    @CurrentUser() currentUser: CurrentUserPayload,
  ) {
    await this.productsService.removeProductFromBasket(currentUser.userId, dto);
    return { message: 'Product deleted from basket successfully' };
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(userRoleEnum.AdminUser)
  @Delete(':id')
  async remove(@Param('id', ParseIdPipe) id: number) {
    await this.productsService.remove(id);
    return { message: 'Product Deleted Successfully' };
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(userRoleEnum.AdminUser)
  @Post(':id/images')
  @UseInterceptors(
    FilesInterceptor('images', MAX_IMAGES_PER_UPLOAD, {
      storage: memoryStorage(),
      limits: {
        fileSize: MAX_IMAGE_SIZE_BYTES,
        files: MAX_IMAGES_PER_UPLOAD,
      },
    }),
  )
  async uploadImages(
    @Param('id', ParseIdPipe) id: number,
    @UploadedFiles(ProductImagesPipe) images: ValidatedImage[],
  ) {
    const product = await this.productsService.addImages(id, images);
    return { data: product, message: 'Images uploaded successfully' };
  }

  // One video per product, up to 30 seconds of H.264 MP4. Uploading again
  // replaces it.
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(userRoleEnum.AdminUser)
  @Post(':id/video')
  @UseInterceptors(
    FileInterceptor('video', {
      storage: memoryStorage(),
      limits: { fileSize: MAX_VIDEO_SIZE_BYTES, files: 1 },
    }),
  )
  async uploadVideo(
    @Param('id', ParseIdPipe) id: number,
    @UploadedFile(ProductVideoPipe) video: ValidatedVideo,
  ) {
    const product = await this.productsService.setVideo(id, video);
    return { data: product, message: 'Video uploaded successfully' };
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(userRoleEnum.AdminUser)
  @Delete(':id/video')
  async removeVideo(@Param('id', ParseIdPipe) id: number) {
    const product = await this.productsService.removeVideo(id);
    return { data: product, message: 'Video removed successfully' };
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(userRoleEnum.AdminUser)
  @Delete(':id/images/:imageId')
  async removeImage(
    @Param('id', ParseIdPipe) id: number,
    @Param('imageId', ParseIdPipe) imageId: number,
  ) {
    const product = await this.productsService.removeImage(id, imageId);
    return { data: product, message: 'Image removed successfully' };
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(userRoleEnum.AdminUser)
  @Patch(':id/images/:imageId/cover')
  async makeCoverImage(
    @Param('id', ParseIdPipe) id: number,
    @Param('imageId', ParseIdPipe) imageId: number,
  ) {
    const product = await this.productsService.makeCoverImage(id, imageId);
    return { data: product, message: 'Cover image set' };
  }

  @HttpCode(HttpStatus.OK)
  @UseGuards(JwtAuthGuard)
  @Post('bookmark')
  async toggleBookmark(
    @Body() createBookmarkDto: CreateBookmarkDto,
    @CurrentUser() currentUser: CurrentUserPayload,
  ) {
    const result = await this.productsService.toggleBookmark(
      currentUser.userId,
      createBookmarkDto,
    );
    return {
      data: result,
      message: result.bookmarked
        ? 'Product bookmarked successfully'
        : 'Bookmark removed successfully',
    };
  }

  // Signing in with a basket already in hand: the guest's lines are
  // folded into the account's basket instead of being thrown away.
  @UseGuards(JwtAuthGuard)
  @Post('basket/merge')
  async mergeBasket(
    @Body() dto: MergeBasketDto,
    @CurrentUser() currentUser: CurrentUserPayload,
  ) {
    const result = await this.productsService.mergeBasket(
      currentUser.userId,
      dto,
    );
    return { data: result, message: 'Basket Merged' };
  }

  @UseGuards(JwtAuthGuard)
  @Post('basket')
  async addItmeToBasket(
    @Body() dto: BasketItemDto,
    @CurrentUser() currentUser: CurrentUserPayload,
  ) {
    const result = await this.productsService.addProductToBasket(
      currentUser.userId,
      dto,
    );
    return { data: result, message: 'Product added to basket successfully' };
  }
}
