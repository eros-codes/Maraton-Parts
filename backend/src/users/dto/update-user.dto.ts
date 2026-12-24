import { IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';
import { IsNewPassword } from '../../common/validation/password';

export class UpdateUserDto {
  @IsOptional()
  @IsString({ message: 'Name should be a string' })
  @IsNotEmpty({ message: "Display name can't be empty" })
  @MaxLength(100, {
    message: 'Display name must be shorter than 100 characters',
  })
  display_name?: string;

  @IsOptional()
  @IsNewPassword()
  password?: string;
}
