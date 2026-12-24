import { PatchType } from '../../common/validation/patch-type';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { BANNER_TINTS } from '../banner-tints';
import { CONTENT_LINK_MESSAGE, CONTENT_LINK_PATTERN } from '../link-pattern';

// Empty text is "none".
const optionalText = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() || null : value;

export class CreateBannerDto {
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @IsNotEmpty({ message: 'A banner needs a title' })
  @MaxLength(80)
  title!: string;

  @IsOptional()
  @Transform(optionalText)
  @IsString()
  @MaxLength(60)
  eyebrow?: string | null;

  @IsOptional()
  @Transform(optionalText)
  @IsString()
  @MaxLength(200)
  subtitle?: string | null;

  @IsOptional()
  @Transform(optionalText)
  @IsString()
  @MaxLength(40)
  cta_label?: string | null;

  @IsOptional()
  @Transform(optionalText)
  @IsString()
  @MaxLength(300)
  @Matches(CONTENT_LINK_PATTERN, { message: CONTENT_LINK_MESSAGE })
  link?: string | null;

  @IsOptional()
  @IsIn(BANNER_TINTS)
  tint?: string;

  @IsOptional()
  @IsInt()
  @Min(-1000)
  @Max(1000)
  sort_order?: number;

  @IsOptional()
  @IsBoolean()
  is_active?: boolean;
}

export class UpdateBannerDto extends PatchType(CreateBannerDto) {}
