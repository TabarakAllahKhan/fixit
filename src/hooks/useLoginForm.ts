import { useRef, useState } from 'react';
import { Keyboard } from 'react-native';
import type { AuthTextInputRef } from '@/components/auth/AuthTextField';
import { useAuth } from '@/context/AuthContext';
import { getAuthErrorMessage } from '@/lib/auth-error';
import {
  isEmailIdentifier,
  normalizeEmail,
  normalizeUsername,
  validateLoginIdentifier,
  validateLoginPassword,
} from '@/lib/auth-validation';
import type { LoginRequest } from '@/types/auth';

type FieldErrors = {
  identifier: string | null;
  password: string | null;
};

const EMPTY_ERRORS: FieldErrors = { identifier: null, password: null };

/**
 * Login form state and handlers, moved unchanged from the former
 * `(auth)/login.tsx` screen so the shared auth screen can keep the Login and
 * Signup forms mounted side by side for the tab switch.
 */
export function useLoginForm() {
  const { signIn } = useAuth();
  const passwordRef = useRef<AuthTextInputRef>(null);
  const submittingRef = useRef(false);

  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<FieldErrors>(EMPTY_ERRORS);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [recoveryNoticeVisible, setRecoveryNoticeVisible] = useState(false);

  function validate(): boolean {
    const nextErrors: FieldErrors = {
      identifier: validateLoginIdentifier(identifier),
      password: validateLoginPassword(password),
    };
    setErrors(nextErrors);
    return !nextErrors.identifier && !nextErrors.password;
  }

  async function handleSubmit() {
    if (submittingRef.current || !validate()) return;

    const value = identifier.trim().toLowerCase();
    const input: LoginRequest = isEmailIdentifier(value)
      ? { email: normalizeEmail(value), password }
      : { username: normalizeUsername(value), password };

    submittingRef.current = true;
    setSubmitting(true);
    setFormError(null);

    try {
      await signIn(input);
      Keyboard.dismiss();
    } catch (error) {
      setFormError(getAuthErrorMessage(error, 'We could not sign you in. Please try again.'));
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  }

  function onIdentifierChange(value: string) {
    setIdentifier(value);
    if (errors.identifier) setErrors((current) => ({ ...current, identifier: null }));
    if (formError) setFormError(null);
  }

  function onPasswordChange(value: string) {
    setPassword(value);
    if (errors.password) setErrors((current) => ({ ...current, password: null }));
    if (formError) setFormError(null);
  }

  function toggleRecoveryNotice() {
    setRecoveryNoticeVisible((visible) => !visible);
  }

  // Refs are returned apart from render state so the React Compiler does not
  // treat every form value as a ref read.
  return {
    refs: { passwordRef },
    identifier,
    password,
    errors,
    formError,
    submitting,
    recoveryNoticeVisible,
    handleSubmit,
    onIdentifierChange,
    onPasswordChange,
    toggleRecoveryNotice,
  };
}

export type LoginForm = Omit<ReturnType<typeof useLoginForm>, 'refs'>;
export type LoginFormRefs = ReturnType<typeof useLoginForm>['refs'];
