import { useCallback, useEffect, useRef, useState } from 'react';
import { Keyboard } from 'react-native';
import type { AuthTextInputRef } from '@/components/auth/AuthTextField';
import { useAuth } from '@/context/AuthContext';
import { ApiError } from '@/lib/api';
import { getAuthErrorMessage } from '@/lib/auth-error';
import {
  normalizeEmail,
  normalizeUsername,
  validateEmail,
  validateSignupPassword,
  validateUsername,
} from '@/lib/auth-validation';

type FieldErrors = {
  email: string | null;
  username: string | null;
  password: string | null;
};

const EMPTY_ERRORS: FieldErrors = { email: null, username: null, password: null };

/**
 * Signup form state and handlers, moved unchanged from the former
 * `(auth)/signup.tsx` screen (including the 900ms success hand-off to
 * `finishSignUp`).
 */
export function useSignupForm() {
  const { signUp, finishSignUp } = useAuth();
  const usernameRef = useRef<AuthTextInputRef>(null);
  const passwordRef = useRef<AuthTextInputRef>(null);
  const submittingRef = useRef(false);
  const successTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [email, setEmail] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<FieldErrors>(EMPTY_ERRORS);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [succeeded, setSucceeded] = useState(false);

  useEffect(() => {
    return () => {
      if (successTimer.current) clearTimeout(successTimer.current);
    };
  }, []);

  const clearFormError = useCallback(() => {
    if (formError) setFormError(null);
  }, [formError]);

  function validate(): boolean {
    const nextErrors: FieldErrors = {
      email: validateEmail(email),
      username: validateUsername(username),
      password: validateSignupPassword(password),
    };
    setErrors(nextErrors);
    return !nextErrors.email && !nextErrors.username && !nextErrors.password;
  }

  async function handleSubmit() {
    if (submittingRef.current || !validate()) return;

    submittingRef.current = true;
    setSubmitting(true);
    setFormError(null);

    try {
      await signUp({
        email: normalizeEmail(email),
        username: normalizeUsername(username),
        password,
      });
      Keyboard.dismiss();
      setSucceeded(true);
      successTimer.current = setTimeout(() => finishSignUp(), 900);
    } catch (error) {
      if (error instanceof ApiError && error.code === 'EMAIL_ALREADY_EXISTS') {
        setErrors((current) => ({
          ...current,
          email: 'An account with this email already exists.',
        }));
      } else if (error instanceof ApiError && error.code === 'USERNAME_ALREADY_EXISTS') {
        setErrors((current) => ({
          ...current,
          username: 'That username is already taken.',
        }));
      } else {
        setFormError(getAuthErrorMessage(error, 'We could not create your account. Please try again.'));
      }
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  }

  function onEmailChange(value: string) {
    setEmail(value);
    if (errors.email) setErrors((current) => ({ ...current, email: null }));
    clearFormError();
  }

  function onUsernameChange(value: string) {
    setUsername(value);
    if (errors.username) setErrors((current) => ({ ...current, username: null }));
    clearFormError();
  }

  function onPasswordChange(value: string) {
    setPassword(value);
    if (errors.password) setErrors((current) => ({ ...current, password: null }));
    clearFormError();
  }

  // Refs are returned apart from render state so the React Compiler does not
  // treat every form value as a ref read.
  return {
    refs: { usernameRef, passwordRef },
    email,
    username,
    password,
    errors,
    formError,
    submitting,
    succeeded,
    handleSubmit,
    onEmailChange,
    onUsernameChange,
    onPasswordChange,
  };
}

export type SignupForm = Omit<ReturnType<typeof useSignupForm>, 'refs'>;
export type SignupFormRefs = ReturnType<typeof useSignupForm>['refs'];
