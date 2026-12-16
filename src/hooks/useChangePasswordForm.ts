import { useCallback, useRef, useState } from 'react';
import { passwordMotion } from '@/constants/theme';
import { useAuth } from '@/context/AuthContext';
import { changePassword } from '@/lib/account-api';
import {
  NO_PASSWORD_ERRORS,
  passwordChangeFailure,
  validatePasswordChange,
  type PasswordErrors,
} from '@/lib/change-password';

export function useChangePasswordForm() {
  const { accessToken, signOut } = useAuth();
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [errors, setErrors] = useState<PasswordErrors>(NO_PASSWORD_ERRORS);
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);
  /** The server accepted the new password; the hand-off shows until sign-out. */
  const [done, setDone] = useState(false);

  const changeCurrent = useCallback((value: string) => {
    setCurrentPassword(value);
    setErrors((previous) => ({ ...previous, current: null, form: null }));
  }, []);

  const changeNew = useCallback((value: string) => {
    setNewPassword(value);
    setErrors((previous) => ({ ...previous, next: null, form: null }));
  }, []);

  const submit = useCallback(async () => {
    if (submittingRef.current) return;
    const validation = validatePasswordChange(currentPassword, newPassword);
    setErrors(validation);
    if (validation.current || validation.next) return;

    submittingRef.current = true;
    setSubmitting(true);
    try {
      await changePassword(accessToken, { currentPassword, newPassword });
    } catch (error) {
      setErrors(passwordChangeFailure(error));
      submittingRef.current = false;
      setSubmitting(false);
      return;
    }

    // Every refresh token is now revoked. Clear the local session; the route
    // guard then leaves the signed-in screens. The short pause shows the
    // "Password updated" hand-off; the timer runs even if the screen is gone.
    setDone(true);
    await new Promise((resolve) => setTimeout(resolve, passwordMotion.handoff.duration));
    try {
      await signOut();
    } catch {
      submittingRef.current = false;
      setSubmitting(false);
      setDone(false);
      setErrors({
        ...NO_PASSWORD_ERRORS,
        form: 'Your password was changed. Close the app and sign in with the new one.',
      });
    }
  }, [accessToken, currentPassword, newPassword, signOut]);

  return {
    currentPassword,
    newPassword,
    errors,
    submitting,
    done,
    changeCurrent,
    changeNew,
    submit,
  };
}
