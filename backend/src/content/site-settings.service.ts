import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { SiteSetting } from './entities/site-setting.entity';
import { SocialLinksDto } from './dto/social-links.dto';
import { AuditActor, AuditService } from '../audit/audit.service';

// Setting key -> the .env variable it overrides.
const SOCIAL = {
  instagramUrl: { key: 'instagram_url', env: 'SHOP_INSTAGRAM_URL' },
  telegramUrl: { key: 'telegram_url', env: 'SHOP_TELEGRAM_URL' },
} as const;
type SocialField = keyof typeof SOCIAL;

export type SocialLinks = Record<SocialField, string | null>;

@Injectable()
export class SiteSettingsService {
  constructor(
    @InjectRepository(SiteSetting)
    private readonly settings: Repository<SiteSetting>,
    private readonly config: ConfigService,
    private readonly audit: AuditService,
  ) {}

  // What the site shows: the panel's value where one was saved, else .env.
  async socialLinks(): Promise<SocialLinks> {
    const fields = Object.keys(SOCIAL) as SocialField[];
    const rows = await this.settings.find({
      where: { key: In(fields.map((field) => SOCIAL[field].key)) },
    });
    const saved = new Map(rows.map((row) => [row.key, row.value]));
    const links = {} as SocialLinks;
    for (const field of fields) {
      const { key, env } = SOCIAL[field];
      const value = saved.has(key)
        ? saved.get(key)
        : this.config.get<string>(env)?.trim();
      links[field] = value || null;
    }
    return links;
  }

  async saveSocialLinks(
    dto: SocialLinksDto,
    actor: AuditActor,
  ): Promise<SocialLinks> {
    const changes: Record<string, string | null> = {};
    for (const field of Object.keys(SOCIAL) as SocialField[]) {
      const value = dto[field];
      if (value === undefined) continue;
      changes[field] = value || null;
      await this.settings.save(
        this.settings.create({ key: SOCIAL[field].key, value: value || null }),
      );
    }
    if (Object.keys(changes).length) {
      await this.audit.record({
        action: 'settings.social_links_updated',
        entityType: 'settings',
        entityId: null,
        actor,
        changes,
      });
    }
    return this.socialLinks();
  }
}
