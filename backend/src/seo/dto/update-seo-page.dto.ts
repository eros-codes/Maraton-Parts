import { Transform } from 'class-transformer';
import { IsOptional, IsString, MaxLength } from 'class-validator';
import { SEO_DESCRIPTION_MAX, SEO_TITLE_MAX } from '../seo-pages';

const trimOrNull = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() || null : value;

export class UpdateSeoPageDto {
  @IsOptional()
  @Transform(trimOrNull)
  @IsString()
  @MaxLength(SEO_TITLE_MAX, {
    message: `The title must be at most ${SEO_TITLE_MAX} characters`,
  })
  title?: string | null;

  @IsOptional()
  @Transform(trimOrNull)
  @IsString()
  @MaxLength(SEO_DESCRIPTION_MAX, {
    message: `The description must be at most ${SEO_DESCRIPTION_MAX} characters`,
  })
  description?: string | null;
}
