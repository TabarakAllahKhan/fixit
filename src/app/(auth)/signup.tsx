import { AuthFormScreen } from '@/components/auth/AuthFormScreen';

/** `/signup` opens the shared auth screen with the Sign up tab active. */
export default function SignupScreen() {
  return <AuthFormScreen initialMode="signup" />;
}
