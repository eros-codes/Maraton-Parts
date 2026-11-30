import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiTags } from '@nestjs/swagger';
import { memoryStorage } from 'multer';
import { BannersService } from './banners.service';
import { ArticlesService, MAX_ARTICLE_PDF_BYTES } from './articles.service';
import { CreateBannerDto, UpdateBannerDto } from './dto/banner.dto';
import { CreateArticleDto, UpdateArticleDto } from './dto/article.dto';
import { SocialLinksDto } from './dto/social-links.dto';
import { SiteSettingsService } from './site-settings.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import userRoleEnum from '../users/enums/userRoleEnum';
import {
  CurrentUser,
  type CurrentUserPayload,
} from '../auth/decorators/current-user.decorator';
import { ParseIdPipe } from '../common/pipes/parse-id.pipe';
import { AuditActor } from '../audit/audit.service';
import { detectImageType } from '../products/utils/image-file';
import { MAX_IMAGE_SIZE_BYTES } from '../products/pipes/product-images.pipe';

const actorOf = (user: CurrentUserPayload): AuditActor => ({
  userId: user.userId,
  label: user.mobile ?? null,
});

function requireFile(file: Express.Multer.File | undefined, field: string) {
  if (!file?.buffer?.length) {
    throw new BadRequestException(`Upload a file in the "${field}" field`);
  }
  return file.buffer;
}

// The hero slider on the home page.
@ApiTags('Banners')
@Controller('banners')
export class BannersController {
  constructor(private readonly banners: BannersService) {}

  @Get()
  async list() {
    return { data: await this.banners.listActive(), message: 'Banners' };
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(userRoleEnum.AdminUser)
  @Get('all')
  async listAll() {
    return { data: await this.banners.listAll(), message: 'All banners' };
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(userRoleEnum.AdminUser)
  @Post()
  async create(
    @Body() dto: CreateBannerDto,
    @CurrentUser() user: CurrentUserPayload,
  ) {
    const banner = await this.banners.create(dto, actorOf(user));
    return { data: banner, message: 'Banner created' };
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(userRoleEnum.AdminUser)
  @Patch(':id')
  async update(
    @Param('id', ParseIdPipe) id: number,
    @Body() dto: UpdateBannerDto,
    @CurrentUser() user: CurrentUserPayload,
  ) {
    const banner = await this.banners.update(id, dto, actorOf(user));
    return { data: banner, message: 'Banner saved' };
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(userRoleEnum.AdminUser)
  @Post(':id/image')
  @UseInterceptors(
    FileInterceptor('image', {
      storage: memoryStorage(),
      limits: { fileSize: MAX_IMAGE_SIZE_BYTES, files: 1 },
    }),
  )
  async setImage(
    @Param('id', ParseIdPipe) id: number,
    @UploadedFile() file: Express.Multer.File | undefined,
    @CurrentUser() user: CurrentUserPayload,
  ) {
    const buffer = requireFile(file, 'image');
    if (!detectImageType(buffer)) {
      throw new BadRequestException(
        'The file is not a JPEG, PNG, GIF or WebP image',
      );
    }
    const banner = await this.banners.setImage(id, buffer, actorOf(user));
    return { data: banner, message: 'Banner image saved' };
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(userRoleEnum.AdminUser)
  @Delete(':id/image')
  async removeImage(
    @Param('id', ParseIdPipe) id: number,
    @CurrentUser() user: CurrentUserPayload,
  ) {
    const banner = await this.banners.removeImage(id, actorOf(user));
    return { data: banner, message: 'Banner image removed' };
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(userRoleEnum.AdminUser)
  @Delete(':id')
  async remove(
    @Param('id', ParseIdPipe) id: number,
    @CurrentUser() user: CurrentUserPayload,
  ) {
    await this.banners.remove(id, actorOf(user));
    return { message: 'Banner deleted' };
  }
}

// Articles: the shelf on the home page and the footer column.
@ApiTags('Articles')
@Controller('articles')
export class ArticlesController {
  constructor(private readonly articles: ArticlesService) {}

  @Get()
  async list() {
    return { data: await this.articles.listActive(), message: 'Articles' };
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(userRoleEnum.AdminUser)
  @Get('all')
  async listAll() {
    return { data: await this.articles.listAll(), message: 'All articles' };
  }

  // "Related reading" on a product page.
  @Get('for-product/:productId')
  async forProduct(@Param('productId', ParseIdPipe) productId: number) {
    return {
      data: await this.articles.forProduct(productId),
      message: 'Articles for this product',
    };
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(userRoleEnum.AdminUser)
  @Post()
  async create(
    @Body() dto: CreateArticleDto,
    @CurrentUser() user: CurrentUserPayload,
  ) {
    const article = await this.articles.create(dto, actorOf(user));
    return { data: article, message: 'Article created' };
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(userRoleEnum.AdminUser)
  @Patch(':id')
  async update(
    @Param('id', ParseIdPipe) id: number,
    @Body() dto: UpdateArticleDto,
    @CurrentUser() user: CurrentUserPayload,
  ) {
    const article = await this.articles.update(id, dto, actorOf(user));
    return { data: article, message: 'Article saved' };
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(userRoleEnum.AdminUser)
  @Post(':id/file')
  @UseInterceptors(
    FileInterceptor('file', {
      storage: memoryStorage(),
      limits: { fileSize: MAX_ARTICLE_PDF_BYTES, files: 1 },
    }),
  )
  async setFile(
    @Param('id', ParseIdPipe) id: number,
    @UploadedFile() file: Express.Multer.File | undefined,
    @CurrentUser() user: CurrentUserPayload,
  ) {
    const article = await this.articles.setFile(
      id,
      requireFile(file, 'file'),
      actorOf(user),
    );
    return { data: article, message: 'Article file saved' };
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(userRoleEnum.AdminUser)
  @Delete(':id')
  async remove(
    @Param('id', ParseIdPipe) id: number,
    @CurrentUser() user: CurrentUserPayload,
  ) {
    await this.articles.remove(id, actorOf(user));
    return { message: 'Article deleted' };
  }
}

// Settings the panel edits on the storefront: the shop's social pages.
@ApiTags('Site settings')
@Controller('site-settings')
export class SiteSettingsController {
  constructor(private readonly settings: SiteSettingsService) {}

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(userRoleEnum.AdminUser)
  @Get('social')
  async social() {
    return { data: await this.settings.socialLinks(), message: 'Social links' };
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(userRoleEnum.AdminUser)
  @Patch('social')
  async saveSocial(
    @Body() dto: SocialLinksDto,
    @CurrentUser() user: CurrentUserPayload,
  ) {
    return {
      data: await this.settings.saveSocialLinks(dto, actorOf(user)),
      message: 'Social links saved',
    };
  }
}
