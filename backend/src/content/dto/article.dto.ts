import { PatchType } from '../../common/validation/patch-type';
import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';
import { ArticleKind } from '../entities/article.entity';

export class CreateArticleDto {
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @IsNotEmpty({ message: 'An article needs a title' })
  @MaxLength(120)
  title!: string;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() || null : value,
  )
  @IsString()
  @MaxLength(250)
  summary?: string | null;

  // "pdf": the file is uploaded next (POST /articles/:id/file).
  @IsEnum(ArticleKind)
  kind!: ArticleKind;

  // A link article's address; a PDF article's comes from its upload.
  @ValidateIf((dto: CreateArticleDto) => dto.kind === ArticleKind.Link)
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @MaxLength(500)
  @Matches(/^https?:\/\/\S+$/i, {
    message: 'A link article needs a full http(s) address',
  })
  url?: string;

  @IsOptional()
  @IsBoolean()
  show_in_footer?: boolean;

  // Shown on the pages of products in these categories (and below them).
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @ArrayUnique()
  @IsInt({ each: true })
  @Min(1, { each: true })
  @Max(2_147_483_647, { each: true })
  categoryIds?: number[];

  // ...and on the pages of these products.
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(100)
  @ArrayUnique()
  @IsInt({ each: true })
  @Min(1, { each: true })
  @Max(2_147_483_647, { each: true })
  productIds?: number[];

  @IsOptional()
  @IsInt()
  @Min(-1000)
  @Max(1000)
  sort_order?: number;

  @IsOptional()
  @IsBoolean()
  is_active?: boolean;
}

export class UpdateArticleDto extends PatchType(CreateArticleDto) {}
