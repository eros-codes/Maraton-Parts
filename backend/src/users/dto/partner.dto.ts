import { Transform } from 'class-transformer';
import {
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';
import { PartnerStatus } from '../enums/partner-status.enum';

const trimmed = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

// A customer asking to buy at wholesale prices.
export class PartnerRequestDto {
  @Transform(trimmed)
  @IsString()
  @IsNotEmpty({ message: 'Name the shop or garage you buy for' })
  @MinLength(2)
  @MaxLength(120)
  businessName!: string;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() || null : value,
  )
  @IsString()
  @MaxLength(500)
  note?: string | null;
}

// The admin's decision. "none" takes partnership away (or clears a
// request) without calling it a rejection.
export class ReviewPartnerDto {
  @IsIn([PartnerStatus.Approved, PartnerStatus.Rejected, PartnerStatus.None])
  status!: PartnerStatus;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() || null : value,
  )
  @IsString()
  @MaxLength(300)
  note?: string | null;
}
