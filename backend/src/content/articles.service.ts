import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { randomUUID } from 'crypto';
import { DataSource, In, IsNull, Not, Repository } from 'typeorm';
import { Category } from '../categories/entities/category.entity';
import { Product } from '../products/entities/product.entity';
import { Article, ArticleKind } from './entities/article.entity';
import { CreateArticleDto, UpdateArticleDto } from './dto/article.dto';
import { FileStorage } from '../common/storage/file-storage';
import { AuditActor, AuditService } from '../audit/audit.service';
import { AppError } from '../common/errors/app-error';
import { ErrorCodes } from '../common/errors/error-codes';

const ARTICLES_FOLDER = 'articles';
export const MAX_ARTICLE_PDF_BYTES = 15 * 1024 * 1024;
const LINK_PATTERN = /^https?:\/\/\S+$/i;

const PUBLIC_FIELDS = {
  id: true,
  title: true,
  summary: true,
  kind: true,
  url: true,
  show_in_footer: true,
} as const;

@Injectable()
export class ArticlesService {
  constructor(
    @InjectRepository(Article) private readonly articles: Repository<Article>,
    private readonly dataSource: DataSource,
    private readonly storage: FileStorage,
    private readonly audit: AuditService,
  ) {}

  // What the storefront shows: active, with somewhere to go.
  async listActive(): Promise<Article[]> {
    return this.articles.find({
      select: PUBLIC_FIELDS,
      where: { is_active: true, url: Not(IsNull()) },
      order: { sort_order: 'ASC', id: 'ASC' },
    });
  }

  async listAll(): Promise<Article[]> {
    return this.articles.find({
      relations: { categories: true, products: true },
      select: {
        categories: { id: true, title: true },
        products: { id: true, title: true },
      },
      order: { sort_order: 'ASC', id: 'ASC' },
    });
  }

  // Related reading for a product page: articles linked to the product
  // itself first, then those linked to one of its categories or a category
  // above them. At most `limit`.
  async forProduct(productId: number, limit = 4): Promise<Article[]> {
    const product = await this.dataSource.getRepository(Product).findOne({
      where: { id: productId },
      relations: { categories: true },
      select: { id: true, categories: { id: true } },
    });
    if (!product) return [];

    // The category tree is small; walk it here rather than in SQL.
    const tree = await this.dataSource
      .getRepository(Category)
      .createQueryBuilder('category')
      .select(['category.id AS id', 'category.parent_id AS parentId'])
      .getRawMany<{ id: number; parentId: number | null }>();
    const parentOf = new Map(tree.map((row) => [Number(row.id), row.parentId]));
    const categoryIds = new Set<number>();
    for (const category of product.categories ?? []) {
      let current: number | null = category.id;
      while (current && !categoryIds.has(current)) {
        categoryIds.add(current);
        const parent = parentOf.get(current);
        current = parent ? Number(parent) : null;
      }
    }

    const direct =
      'EXISTS (SELECT 1 FROM article_products ap WHERE ap.article_id = article.id AND ap.product_id = :productId)';
    const linked = [direct];
    if (categoryIds.size) {
      linked.push(
        'EXISTS (SELECT 1 FROM article_categories ac WHERE ac.article_id = article.id AND ac.category_id IN (:...categoryIds))',
      );
    }
    const rows = await this.articles
      .createQueryBuilder('article')
      .select([
        'article.id AS id',
        'article.title AS title',
        'article.summary AS summary',
        'article.kind AS kind',
        'article.url AS url',
      ])
      .addSelect(direct, 'direct')
      .where('article.is_active = 1')
      .andWhere('article.url IS NOT NULL')
      .andWhere(`(${linked.join(' OR ')})`)
      .setParameters({ productId, categoryIds: [...categoryIds] })
      .orderBy('direct', 'DESC')
      .addOrderBy('article.sort_order', 'ASC')
      .addOrderBy('article.id', 'ASC')
      .limit(limit)
      .getRawMany<{
        id: number;
        title: string;
        summary: string | null;
        kind: ArticleKind;
        url: string;
      }>();
    return rows.map(
      (row) =>
        ({
          id: Number(row.id),
          title: row.title,
          summary: row.summary,
          kind: row.kind,
          url: row.url,
        }) as Article,
    );
  }

  // The categories and products an article is linked to, checked to exist.
  private async linksFrom(dto: {
    categoryIds?: number[];
    productIds?: number[];
  }): Promise<Partial<Pick<Article, 'categories' | 'products'>>> {
    const links: Partial<Pick<Article, 'categories' | 'products'>> = {};
    if (dto.categoryIds !== undefined) {
      const found = dto.categoryIds.length
        ? await this.dataSource
            .getRepository(Category)
            .find({ where: { id: In(dto.categoryIds) }, select: { id: true } })
        : [];
      if (found.length !== dto.categoryIds.length) {
        throw AppError.badRequest(
          ErrorCodes.VALIDATION_FAILED,
          'One or more categories do not exist',
        );
      }
      links.categories = found;
    }
    if (dto.productIds !== undefined) {
      const found = dto.productIds.length
        ? await this.dataSource
            .getRepository(Product)
            .find({ where: { id: In(dto.productIds) }, select: { id: true } })
        : [];
      if (found.length !== dto.productIds.length) {
        throw AppError.badRequest(
          ErrorCodes.VALIDATION_FAILED,
          'One or more products do not exist',
        );
      }
      links.products = found;
    }
    return links;
  }

  private async saveLinks(
    id: number,
    links: Partial<Pick<Article, 'categories' | 'products'>>,
  ): Promise<void> {
    if (!links.categories && !links.products) return;
    await this.articles.save({ id, ...links });
  }

  async create(dto: CreateArticleDto, actor: AuditActor): Promise<Article> {
    const links = await this.linksFrom(dto);
    const sortOrder =
      dto.sort_order ?? ((await this.articles.maximum('sort_order')) ?? 0) + 10;
    const article = await this.articles.save(
      this.articles.create({
        title: dto.title,
        summary: dto.summary ?? null,
        kind: dto.kind,
        url: dto.kind === ArticleKind.Link ? (dto.url ?? null) : null,
        show_in_footer: dto.show_in_footer ?? true,
        sort_order: sortOrder,
        is_active: dto.is_active ?? true,
      }),
    );
    await this.saveLinks(article.id, links);
    await this.audit.record({
      action: 'article.created',
      entityType: 'article',
      entityId: article.id,
      actor,
      changes: { title: article.title, kind: article.kind },
    });
    return this.findOne(article.id);
  }

  async update(
    id: number,
    dto: UpdateArticleDto,
    actor: AuditActor,
  ): Promise<Article> {
    const current = await this.findWithKey(id);
    const links = await this.linksFrom(dto);
    const kind = dto.kind ?? current.kind;
    const changes: Partial<Article> = {};
    for (const key of [
      'title',
      'summary',
      'show_in_footer',
      'sort_order',
      'is_active',
    ] as const) {
      if (dto[key] !== undefined) {
        (changes as Record<string, unknown>)[key] = dto[key];
      }
    }

    let dropFile: string | null = null;
    if (kind === ArticleKind.Link) {
      const url =
        dto.url ?? (current.kind === ArticleKind.Link ? current.url : null);
      if (!url || !LINK_PATTERN.test(url) || url.length > 500) {
        throw AppError.badRequest(
          ErrorCodes.VALIDATION_FAILED,
          'A link article needs a full http(s) address',
        );
      }
      changes.kind = ArticleKind.Link;
      changes.url = url;
      if (current.file_key) {
        // A PDF article turned into a link: its file goes.
        changes.file_key = null;
        dropFile = current.file_key;
      }
    } else if (current.kind !== ArticleKind.Pdf) {
      // A link turned into a PDF waits for its file.
      changes.kind = ArticleKind.Pdf;
      changes.url = null;
    }

    await this.saveLinks(id, links);
    if (links.categories || links.products) {
      await this.audit.record({
        action: 'article.links_updated',
        entityType: 'article',
        entityId: id,
        actor,
        changes: {
          categoryIds: links.categories?.map((c) => c.id),
          productIds: links.products?.map((p) => p.id),
        },
      });
    }
    if (Object.keys(changes).length) {
      await this.articles.update({ id }, changes);
      if (dropFile) await this.storage.delete(dropFile);
      await this.audit.record({
        action: 'article.updated',
        entityType: 'article',
        entityId: id,
        actor,
        changes: { ...changes, file_key: undefined },
      });
    }
    return this.findOne(id);
  }

  // A PDF article's file. Checked by its first bytes, not its name.
  async setFile(
    id: number,
    buffer: Buffer,
    actor: AuditActor,
  ): Promise<Article> {
    const current = await this.findWithKey(id);
    if (!isPdf(buffer)) {
      throw AppError.badRequest(ErrorCodes.NOT_A_PDF, 'The file is not a PDF');
    }
    const key = `${ARTICLES_FOLDER}/${randomUUID()}.pdf`;
    await this.storage.save(key, buffer);
    try {
      await this.articles.update(
        { id },
        {
          kind: ArticleKind.Pdf,
          url: this.storage.getPublicUrl(key),
          file_key: key,
        },
      );
    } catch (error) {
      await this.storage.delete(key);
      throw error;
    }
    if (current.file_key) await this.storage.delete(current.file_key);
    await this.audit.record({
      action: 'article.file_set',
      entityType: 'article',
      entityId: id,
      actor,
      changes: { bytes: buffer.length },
    });
    return this.findOne(id);
  }

  async remove(id: number, actor: AuditActor): Promise<void> {
    const current = await this.findWithKey(id);
    await this.articles.delete({ id });
    if (current.file_key) await this.storage.delete(current.file_key);
    await this.audit.record({
      action: 'article.deleted',
      entityType: 'article',
      entityId: id,
      actor,
      changes: { title: current.title },
    });
  }

  private async findOne(id: number): Promise<Article> {
    const article = await this.articles.findOne({
      where: { id },
      relations: { categories: true, products: true },
      select: {
        categories: { id: true, title: true },
        products: { id: true, title: true },
      },
    });
    if (!article) throw new NotFoundException(`Article ${id} not found`);
    return article;
  }

  private async findWithKey(id: number): Promise<Article> {
    const article = await this.articles
      .createQueryBuilder('article')
      .addSelect('article.file_key')
      .where('article.id = :id', { id })
      .getOne();
    if (!article) throw new NotFoundException(`Article ${id} not found`);
    return article;
  }
}

function isPdf(buffer: Buffer | undefined): boolean {
  return (
    !!buffer &&
    buffer.length > 5 &&
    buffer.subarray(0, 5).toString('latin1') === '%PDF-'
  );
}
