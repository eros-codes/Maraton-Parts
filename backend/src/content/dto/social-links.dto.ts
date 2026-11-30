import { Transform } from 'class-transformer';
import { IsOptional, IsString, Matches, MaxLength } from 'class-validator';

const optionalUrl = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

// The shop's pages elsewhere. Empty takes the link off the site.
export class SocialLinksDto {
  @IsOptional()
  @Transform(optionalUrl)
  @IsString()
  @MaxLength(300)
  @Matches(/^(https:\/\/(www\.)?instagram\.com\/\S+)?$/i, {
    message: 'Instagram link must be an https://instagram.com/... address',
  })
  instagramUrl?: string;

  @IsOptional()
  @Transform(optionalUrl)
  @IsString()
  @MaxLength(300)
  @Matches(/^(https:\/\/(t\.me|telegram\.me)\/\S+)?$/i, {
    message: 'Telegram link must be an https://t.me/... address',
  })
  telegramUrl?: string;
}
