import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { randomUUID } from 'crypto';
import { Repository } from 'typeorm';
import { Banner } from './entities/banner.entity';
import { CreateBannerDto, UpdateBannerDto } from './dto/banner.dto';
import { FileStorage } from '../common/storage/file-storage';
import { AuditActor, AuditService } from '../audit/audit.service';
import { ProductImageProcessor } from '../products/images/product-image-processor';

const BANNERS_FOLDER = 'banners';

// What the storefront needs of a slide.
const PUBLIC_FIELDS = {
  id: true,
  eyebrow: true,
  title: true,
  subtitle: true,
  cta_label: true,
  link: true,
  image_url: true,
  tint: true,
} as const;

@Injectable()
export class BannersService {
  constructor(
    @InjectRepository(Banner) private readonly banners: Repository<Banner>,
    private readonly storage: FileStorage,
    private readonly images: ProductImageProcessor,
    private readonly audit: AuditService,
  ) {}

  // The slides the home page shows, in order.
  async listActive(): Promise<Banner[]> {
    return this.banners.find({
      select: PUBLIC_FIELDS,
      where: { is_active: true },
      order: { sort_order: 'ASC', id: 'ASC' },
    });
  }

  async listAll(): Promise<Banner[]> {
    return this.banners.find({ order: { sort_order: 'ASC', id: 'ASC' } });
  }

  async create(dto: CreateBannerDto, actor: AuditActor): Promise<Banner> {
    // New slides go last unless told otherwise.
    const sortOrder =
      dto.sort_order ?? ((await this.banners.maximum('sort_order')) ?? 0) + 10;
    const banner = await this.banners.save(
      this.banners.create({
        title: dto.title,
        eyebrow: dto.eyebrow ?? null,
        subtitle: dto.subtitle ?? null,
        cta_label: dto.cta_label ?? null,
        link: dto.link ?? null,
        tint: dto.tint ?? 'cream',
        sort_order: sortOrder,
        is_active: dto.is_active ?? true,
      }),
    );
    await this.audit.record({
      action: 'banner.created',
      entityType: 'banner',
      entityId: banner.id,
      actor,
      changes: { title: banner.title },
    });
    return this.findOne(banner.id);
  }

  async update(
    id: number,
    dto: UpdateBannerDto,
    actor: AuditActor,
  ): Promise<Banner> {
    await this.findOne(id);
    const changes: Partial<Banner> = {};
    for (const key of [
      'title',
      'eyebrow',
      'subtitle',
      'cta_label',
      'link',
      'tint',
      'sort_order',
      'is_active',
    ] as const) {
      if (dto[key] !== undefined) {
        (changes as Record<string, unknown>)[key] = dto[key];
      }
    }
    if (Object.keys(changes).length) {
      await this.banners.update({ id }, changes);
      await this.audit.record({
        action: 'banner.updated',
        entityType: 'banner',
        entityId: id,
        actor,
        changes,
      });
    }
    return this.findOne(id);
  }

  // The picture is re-encoded (WebP, at most 1600px, no EXIF) like a
  // product photo, and replaces the one before.
  async setImage(
    id: number,
    buffer: Buffer,
    actor: AuditActor,
  ): Promise<Banner> {
    const current = await this.findWithKey(id);
    const renditions = await this.images.renditions(buffer);
    const largest = renditions[renditions.length - 1];
    const key = `${BANNERS_FOLDER}/${randomUUID()}.webp`;
    await this.storage.save(key, largest.buffer);
    try {
      await this.banners.update(
        { id },
        { image_url: this.storage.getPublicUrl(key), image_key: key },
      );
    } catch (error) {
      await this.storage.delete(key);
      throw error;
    }
    if (current.image_key) await this.storage.delete(current.image_key);
    await this.audit.record({
      action: 'banner.image_set',
      entityType: 'banner',
      entityId: id,
      actor,
    });
    return this.findOne(id);
  }

  // Back to no picture of its own.
  async removeImage(id: number, actor: AuditActor): Promise<Banner> {
    const current = await this.findWithKey(id);
    await this.banners.update({ id }, { image_url: null, image_key: null });
    if (current.image_key) await this.storage.delete(current.image_key);
    await this.audit.record({
      action: 'banner.image_removed',
      entityType: 'banner',
      entityId: id,
      actor,
    });
    return this.findOne(id);
  }

  async remove(id: number, actor: AuditActor): Promise<void> {
    const current = await this.findWithKey(id);
    await this.banners.delete({ id });
    if (current.image_key) await this.storage.delete(current.image_key);
    await this.audit.record({
      action: 'banner.deleted',
      entityType: 'banner',
      entityId: id,
      actor,
      changes: { title: current.title },
    });
  }

  private async findOne(id: number): Promise<Banner> {
    const banner = await this.banners.findOneBy({ id });
    if (!banner) throw new NotFoundException(`Banner ${id} not found`);
    return banner;
  }

  private async findWithKey(id: number): Promise<Banner> {
    const banner = await this.banners
      .createQueryBuilder('banner')
      .addSelect('banner.image_key')
      .where('banner.id = :id', { id })
      .getOne();
    if (!banner) throw new NotFoundException(`Banner ${id} not found`);
    return banner;
  }
}
