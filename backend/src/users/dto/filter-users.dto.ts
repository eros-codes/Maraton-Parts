import { Transform } from 'class-transformer';
import { IsEnum, IsOptional, IsString, MaxLength } from 'class-validator';
import userRoleEnum from '../enums/userRoleEnum';
import { PartnerStatus } from '../enums/partner-status.enum';
import { PaginationQueryDto } from '../../common/dto/pagination-query.dto';

export class FilterUserDto extends PaginationQueryDto {
  @IsOptional()
  @IsEnum(userRoleEnum)
  role?: userRoleEnum;

  @IsOptional()
  @IsEnum(PartnerStatus)
  partnerStatus?: PartnerStatus;

  // Part of a mobile number or a name.
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @MaxLength(100)
  search?: string;
}
