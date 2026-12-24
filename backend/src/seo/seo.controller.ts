import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { SeoService } from './seo.service';
import { StorefrontPageService } from './storefront-page.service';
import { UpdateSeoPageDto } from './dto/update-seo-page.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import userRoleEnum from '../users/enums/userRoleEnum';
import {
  CurrentUser,
  type CurrentUserPayload,
} from '../auth/decorators/current-user.decorator';

@ApiTags('SEO')
@Controller('seo')
export class SeoController {
  constructor(
    private readonly seo: SeoService,
    private readonly pages: StorefrontPageService,
  ) {}

  // The storefront: titles and descriptions the panel set for fixed pages.
  @Get('pages')
  async publicPages() {
    return { data: await this.seo.publicPages(), message: 'SEO settings' };
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(userRoleEnum.AdminUser)
  @Get('pages/all')
  async allPages() {
    return {
      data: await this.seo.allPages(),
      message: 'SEO settings for every page',
    };
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(userRoleEnum.AdminUser)
  @Patch('pages/:key')
  async updatePage(
    @Param('key') key: string,
    @Body() dto: UpdateSeoPageDto,
    @CurrentUser() currentUser: CurrentUserPayload,
  ) {
    const page = await this.seo.updatePage(key, dto, {
      userId: currentUser.userId,
      label: currentUser.mobile ?? null,
    });
    return { data: page, message: 'SEO settings saved' };
  }

  // nginx serves these at the store's /robots.txt and /sitemap.xml.
  // Plain text and XML, not the JSON envelope, so they write the response.
  @Get('robots.txt')
  robots(@Req() request: Request, @Res() response: Response) {
    response
      .status(200)
      .type('text/plain; charset=utf-8')
      .setHeader('Cache-Control', 'public, max-age=3600')
      .send(this.seo.robots(this.site(request)));
  }

  @Get('sitemap.xml')
  async sitemap(@Req() request: Request, @Res() response: Response) {
    response
      .status(200)
      .type('application/xml; charset=utf-8')
      .setHeader('Cache-Control', 'public, max-age=3600')
      .send(await this.seo.sitemap(this.site(request)));
  }

  // Every storefront page that is not a file: nginx sends the request here
  // as /seo/page/<the page's own address>, and gets the built index.html
  // back with that page's head filled in, and a real 404 where there is
  // nothing. If this fails, nginx falls back to the plain index.html, so
  // the shop never depends on it (deploy/nginx/maraton-parts.conf).
  @Get(['page', 'page/*path'])
  async page(@Req() request: Request, @Res() response: Response) {
    const url = request.originalUrl.replace(/^\/seo\/page/, '') || '/';
    const page = await this.pages.render(url, this.site(request));
    response
      .status(page.status)
      .type('text/html; charset=utf-8')
      // Never kept without asking: a deploy changes the asset names in it.
      .setHeader('Cache-Control', 'no-cache')
      .send(page.html);
  }

  private site(request: Request): string {
    return this.seo.siteUrl(
      request.get('host') ?? 'localhost',
      request.protocol,
    );
  }
}
