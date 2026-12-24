import { applyDecorators } from '@nestjs/common';
import {
  IsString,
  Matches,
  MaxLength,
  MinLength,
  registerDecorator,
} from 'class-validator';
import { PASSWORD_MAX_LENGTH } from '../constants/limits';

export const PASSWORD_MIN_LENGTH = 8;

// Passwords that satisfy "upper, lower, digit" and are still among the
// first a guessing tool tries, compared without case or symbols.
const COMMON = new Set([
  'aa123456',
  'aa1234567',
  'aa12345678',
  'aa123456789',
  'abc12345',
  'abc123456',
  'abcd1234',
  'abcd12345',
  'admin123',
  'admin1234',
  'admin12345',
  'administrator1',
  'asdf1234',
  'changeme1',
  'iloveyou1',
  'iran1234',
  'iran12345',
  'letmein1',
  'passw0rd',
  'passw0rd1',
  'password1',
  'password12',
  'password123',
  'password1234',
  'q1w2e3r4',
  'q1w2e3r4t5',
  'qazwsx123',
  'qwer1234',
  'qwerty12',
  'qwerty123',
  'qwerty1234',
  'qwerty12345',
  'test1234',
  'welcome1',
  'welcome123',
  '1q2w3e4r',
  '1q2w3e4r5t',
  '1qaz2wsx',
  'maraton1',
  'maraton123',
  'maraton1234',
  'maratonparts1',
  'maratonparts123',
]);

export const isCommonPassword = (password: string): boolean =>
  COMMON.has(
    password
      .toLowerCase()
      .replace(/@/g, 'a')
      .replace(/\$/g, 's')
      .replace(/[^a-z0-9]/g, ''),
  );

function NotCommonPassword() {
  return (target: object, propertyName: string | symbol) =>
    registerDecorator({
      name: 'notCommonPassword',
      target: target.constructor,
      propertyName: propertyName as string,
      options: { message: 'This password is one of the first anyone guesses' },
      validator: {
        validate: (value: unknown) =>
          typeof value !== 'string' || !isCommonPassword(value),
      },
    });
}

// The one rule for every form that sets a password. Sign-up and the panel
// used to accept "abcd1234" while changing it later did not. Never on a
// sign-in form: an older password has to keep working there.
export function IsNewPassword() {
  return applyDecorators(
    IsString({ message: 'Password should be a string' }),
    MinLength(PASSWORD_MIN_LENGTH, {
      message: `Password must be at least ${PASSWORD_MIN_LENGTH} characters`,
    }),
    MaxLength(PASSWORD_MAX_LENGTH, {
      message: `Password must be at most ${PASSWORD_MAX_LENGTH} characters`,
    }),
    Matches(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).+$/, {
      message:
        'Password must contain at least one uppercase letter, one lowercase letter and one digit',
    }),
    NotCommonPassword(),
  );
}
