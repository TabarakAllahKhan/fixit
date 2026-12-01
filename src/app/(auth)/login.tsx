import { AuthFormScreen } from '@/components/auth/AuthFormScreen';

/** `/login` opens the shared auth screen with the Log in tab active. */
export default function LoginScreen() {
  return <AuthFormScreen initialMode="login" />;
}
