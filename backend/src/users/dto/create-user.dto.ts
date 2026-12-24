import {
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
} from 'class-validator';
import userRoleEnum from '../enums/userRoleEnum';
import { NormalizeDigits } from '../../common/validation/normalize';
import { IsNewPassword } from '../../common/validation/password';

export class CreateUserDto {
  @IsNotEmpty({ message: "Mobile number can't be empty" })
  @IsString({ message: 'Mobile number should be a string' })
  @Matches(/^09\d{9}$/, {
    message: 'Mobile number must be a valid Iranian phone number.',
  })
  @NormalizeDigits()
  mobile!: string;

  @IsString({ message: 'Name should be a string' })
  @IsNotEmpty({ message: "Display name can't be empty" })
  @MaxLength(100, {
    message: 'Display name must be shorter than 100 characters',
  })
  display_name!: string;

  @IsNotEmpty({ message: "Password can't be empty" })
  @IsNewPassword()
  password!: string;

  @IsEnum(userRoleEnum)
  @IsOptional()
  role!: userRoleEnum;
}
