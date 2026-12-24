import { IsNotEmpty, IsString, Matches, MaxLength } from 'class-validator';
import { NormalizeDigits } from '../../common/validation/normalize';
import { IsNewPassword } from '../../common/validation/password';
import { PASSWORD_MAX_LENGTH } from '../../common/constants/limits';

export class ForgotPasswordDto {
  @NormalizeDigits()
  @IsString()
  @IsNotEmpty({ message: 'Mobile number is required' })
  @Matches(/^09\d{9}$/, { message: 'Mobile number must look like 09123456789' })
  mobile!: string;
}

export class ResetPasswordDto {
  @NormalizeDigits()
  @IsString()
  @IsNotEmpty({ message: 'Mobile number is required' })
  @Matches(/^09\d{9}$/, { message: 'Mobile number must look like 09123456789' })
  mobile!: string;

  @NormalizeDigits()
  @IsString()
  @Matches(/^\d{6}$/, { message: 'The verification code is 6 digits' })
  code!: string;

  @IsNewPassword()
  password!: string;
}

export class ChangePasswordDto {
  @IsString()
  @IsNotEmpty({ message: 'Your current password is required' })
  @MaxLength(PASSWORD_MAX_LENGTH)
  currentPassword!: string;

  @IsNewPassword()
  newPassword!: string;
}

// Signing in with a code sent to the number, instead of the password.
export class OtpLoginRequestDto extends ForgotPasswordDto {}

export class OtpLoginDto extends ForgotPasswordDto {
  @NormalizeDigits()
  @IsString()
  @Matches(/^\d{6}$/, { message: 'The verification code is 6 digits' })
  code!: string;
}
