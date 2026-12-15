export interface PasswordStrength {
  /** Filled segments of the four-part meter. */
  segments: 0 | 1 | 2 | 3 | 4;
  label: 'Too short' | 'Okay' | 'Good' | 'Strong';
  /** The only real rule (same as `validateSignupPassword`). */
  lengthOk: boolean;
}

/**
 * Visual hint for the sign-up meter, based on length only. It never blocks a
 * submit: the rule stays 8 to 72 characters.
 */
export function passwordStrength(password: string): PasswordStrength {
  const { length } = password;
  const lengthOk = length >= 8 && length <= 72;
  if (length === 0) return { segments: 0, label: 'Too short', lengthOk };
  if (length < 8) return { segments: 1, label: 'Too short', lengthOk };
  if (length < 12) return { segments: 2, label: 'Okay', lengthOk };
  if (length < 16) return { segments: 3, label: 'Good', lengthOk };
  return { segments: 4, label: 'Strong', lengthOk };
}
