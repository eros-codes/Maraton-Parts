// What a one-time code is for. Both flows use the same table and the
// same throttling, but they are separate codes.
enum OtpPurposeEnum {
  Register = 'register',
  PasswordReset = 'password_reset',
  // Signing in with a code instead of the password.
  Login = 'login',
}

export default OtpPurposeEnum;
