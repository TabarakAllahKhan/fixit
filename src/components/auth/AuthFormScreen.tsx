import { useEffect, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { useRouter } from 'expo-router';
import Animated, {
  Easing,
  FadeIn,
  LinearTransition,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';
import { SafeAreaView } from '@/components/auth/AnimatedView';
import { AuthFormField, AuthPasswordField } from '@/components/auth/AuthFormField';
import { AuthHeader } from '@/components/auth/AuthHeader';
import type { AuthMode } from '@/components/auth/AuthModeSwitcher';
import { AuthNotice } from '@/components/auth/AuthNotice';
import { AuthSubmitButton } from '@/components/auth/AuthSubmitButton';
import { SoftGlow } from '@/components/auth/SoftGlow';
import { authMotion, colors, shadows } from '@/constants/theme';
import { useKeyboardVisible } from '@/hooks/useKeyboardVisible';
import { useLoginForm, type LoginForm, type LoginFormRefs } from '@/hooks/useLoginForm';
import { useSignupForm, type SignupForm, type SignupFormRefs } from '@/hooks/useSignupForm';

/** Below this window height the title block tightens (e.g. 360 × 640, 375 × 667). */
const SHORT_VIEWPORT = 700;
const EASE_OUT = Easing.out(Easing.cubic);

/** Layout-only: lets the animated sheet wrapper fill the rest of the screen. */
const styles = StyleSheet.create({ grow: { flexGrow: 1 } });

const COPY = {
  login: { title: 'Welcome back', subtitle: 'Log in to continue your diagnoses.' },
  signup: { title: 'Create your account', subtitle: 'Set up your Fix-It account to get started.' },
  signupDone: { title: 'Account created', subtitle: 'Your Fix-It account is ready.' },
} as const;

interface Props {
  /** Tab shown on open: `/login` → login, `/signup` → signup. */
  initialMode: AuthMode;
}

/**
 * Shared Login / Signup screen (approved Penpot "Auth — 02 Login",
 * "03 Signup", "04 States", "04b Keyboard-Up", "05 Motion Spec").
 *
 * Both forms' state lives in their hooks for the whole visit, so switching
 * tabs only cross-fades the sheet contents; the header, title area and sheet
 * stay mounted. Entrance: title 0–220ms, then the sheet rises 36 → 0 over
 * 180–480ms, all on the UI thread and skipped under reduced motion.
 */
export function AuthFormScreen({ initialMode }: Props) {
  const router = useRouter();
  const { refs: loginRefs, ...login } = useLoginForm();
  const { refs: signupRefs, ...signup } = useSignupForm();
  const [mode, setMode] = useState<AuthMode>(initialMode);

  const reduceMotion = useReducedMotion();
  const keyboardVisible = useKeyboardVisible();
  const { height } = useWindowDimensions();
  const short = height < SHORT_VIEWPORT;

  const titleIn = useSharedValue(reduceMotion ? 1 : 0);
  const sheetIn = useSharedValue(reduceMotion ? 1 : 0);
  /** Becomes true on the first tab switch, so the cross-fades never replay the entrance. */
  const [switched, setSwitched] = useState(false);

  useEffect(() => {
    if (reduceMotion) {
      titleIn.value = 1;
      sheetIn.value = 1;
      return;
    }
    const { title, sheet } = authMotion;
    titleIn.value = withDelay(title.delay, withTiming(1, { duration: title.duration, easing: EASE_OUT }));
    sheetIn.value = withDelay(sheet.delay, withTiming(1, { duration: sheet.duration, easing: EASE_OUT }));
    // Entrance plays once per visit; it must not restart on re-renders.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const titleStyle = useAnimatedStyle(() => ({
    opacity: titleIn.value,
    transform: [{ translateY: authMotion.title.offset * (1 - titleIn.value) }],
  }));
  const sheetStyle = useAnimatedStyle(() => ({
    opacity: sheetIn.value,
    transform: [{ translateY: authMotion.sheet.offset * (1 - sheetIn.value) }],
  }));
  // Tab switch = local state only (no navigation, header/logo stay mounted).
  // Keyed `entering` fades start at opacity 0 on mount, so the incoming
  // content can never flash at full opacity first; layout transitions glide
  // the CTA and sheet instead of snapping. All skipped under reduced motion.
  const animateSwitch = switched && !reduceMotion;
  const layoutTransition = reduceMotion
    ? undefined
    : LinearTransition.duration(authMotion.layout.duration).easing(EASE_OUT);
  const headingFade = animateSwitch ? FadeIn.duration(authMotion.heading.duration).easing(EASE_OUT) : undefined;
  const fieldsFade = animateSwitch ? FadeIn.duration(authMotion.fields.duration).easing(EASE_OUT) : undefined;

  function changeMode(next: AuthMode) {
    setSwitched(true);
    setMode(next);
  }

  const signupDone = mode === 'signup' && signup.succeeded;
  const cta =
    mode === 'login'
      ? { label: 'Log in', loadingLabel: 'Logging in…', loading: login.submitting, submit: login.handleSubmit }
      : { label: 'Create account', loadingLabel: 'Creating account…', loading: signup.submitting, submit: signup.handleSubmit };

  function goBack() {
    if (router.canGoBack()) router.back();
    else router.replace('/welcome');
  }

  const copy = mode === 'login' ? COPY.login : signup.succeeded ? COPY.signupDone : COPY.signup;
  const compact = keyboardVisible;

  return (
    <View className="flex-1 overflow-hidden bg-background">
      <SoftGlow size={160} color={colors.accentSoft} className="-right-[57px] -top-[88px]" />
      <SafeAreaView edges={['top', 'left', 'right']} className="flex-1">
        <AuthHeader mode={mode} onModeChange={changeMode} onBack={goBack} />

        <KeyboardAvoidingView
          className="flex-1"
          behavior={Platform.OS === 'android' ? 'padding' : undefined}
        >
          <ScrollView
            className="flex-1"
            contentContainerClassName="grow"
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
            automaticallyAdjustKeyboardInsets={Platform.OS === 'ios'}
            bounces={false}
            showsVerticalScrollIndicator={false}
          >
            <View className="w-full max-w-[480px] grow self-center">
              {/* Animated.View carries only animated styles; layout and colors
                  live on the plain className Views inside (see AnimatedView.ts). */}
              <Animated.View style={titleStyle}>
                <Animated.View layout={layoutTransition}>
                  <View className={`px-[24px] ${compact ? 'py-[16px]' : short ? 'pb-[24px] pt-[16px]' : 'py-[32px]'}`}>
                    <Animated.View key={`heading-${copy.title}`} entering={headingFade}>
                      <View className="gap-[8px]">
                        <Text
                          accessibilityRole="header"
                          className={`font-manrope-bold text-primary ${compact ? 'text-title-compact' : 'text-display'}`}
                        >
                          {copy.title}
                        </Text>
                        {compact ? null : (
                          <Text className="font-manrope text-body-lg text-secondary">{copy.subtitle}</Text>
                        )}
                      </View>
                    </Animated.View>
                  </View>
                </Animated.View>
              </Animated.View>

              <Animated.View style={[styles.grow, sheetStyle]}>
                <Animated.View layout={layoutTransition} style={styles.grow}>
                  <View className="grow rounded-t-sheet bg-surface" style={shadows.sheet}>
                    <SafeAreaView edges={['bottom']} className="grow">
                      <View className={`px-[24px] ${compact ? 'gap-[16px] py-[24px]' : 'gap-[32px] pb-[40px] pt-[32px]'}`}>
                        <Animated.View
                          key={`fields-${mode}${signupDone ? '-done' : ''}`}
                          entering={fieldsFade}
                          layout={layoutTransition}
                        >
                          {mode === 'login' ? (
                            <LoginFields form={login} passwordRef={loginRefs.passwordRef} compact={compact} />
                          ) : (
                            <SignupFields
                              form={signup}
                              usernameRef={signupRefs.usernameRef}
                              passwordRef={signupRefs.passwordRef}
                              compact={compact}
                            />
                          )}
                        </Animated.View>

                        {signupDone ? null : (
                          // The CTA stays mounted across tabs and glides to its new
                          // position (240ms) while the fields above cross-fade.
                          <Animated.View layout={layoutTransition}>
                            <AuthSubmitButton
                              label={cta.label}
                              loadingLabel={cta.loadingLabel}
                              loading={cta.loading}
                              onPress={() => void cta.submit()}
                            />
                          </Animated.View>
                        )}
                      </View>
                    </SafeAreaView>
                  </View>
                </Animated.View>
              </Animated.View>
            </View>
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </View>
  );
}

function LoginFields({
  form,
  passwordRef,
  compact,
}: {
  form: LoginForm;
  passwordRef: LoginFormRefs['passwordRef'];
  compact: boolean;
}) {
  // Fields + inline error; the CTA lives in the parent so it can stay mounted.
  return (
    <View className={compact ? 'gap-[16px]' : 'gap-[32px]'}>
      <View className={compact ? 'gap-[16px]' : 'gap-[24px]'}>
        <AuthFormField
          label="Email or username"
          value={form.identifier}
          onChangeText={form.onIdentifierChange}
          error={form.errors.identifier}
          placeholder="Enter email or username"
          icon="account-outline"
          autoComplete="username"
          textContentType="username"
          keyboardType="default"
          autoCapitalize="none"
          autoCorrect={false}
          returnKeyType="next"
          blurOnSubmit={false}
          editable={!form.submitting}
          onSubmitEditing={() => passwordRef.current?.focus()}
        />

        <View className={compact ? 'gap-[0px]' : 'gap-[8px]'}>
          <AuthPasswordField
            ref={passwordRef}
            label="Password"
            value={form.password}
            onChangeText={form.onPasswordChange}
            error={form.errors.password}
            placeholder="Enter password"
            autoComplete="current-password"
            textContentType="password"
            returnKeyType="done"
            editable={!form.submitting}
            onSubmitEditing={() => void form.handleSubmit()}
          />
          <View className="items-end">
            <Pressable
              onPress={form.toggleRecoveryNotice}
              accessibilityRole="button"
              accessibilityLabel="Forgot password"
              accessibilityHint="Shows information about password recovery"
              accessibilityState={{ expanded: form.recoveryNoticeVisible }}
              hitSlop={8}
              style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}
              className="min-h-[44px] justify-center"
            >
              <Text className="font-manrope-semibold text-body text-brand">Forgot password?</Text>
            </Pressable>
          </View>
          {form.recoveryNoticeVisible ? (
            <Text accessibilityLiveRegion="polite" className="font-manrope-medium text-label text-secondary">
              {"Password recovery isn't available yet."}
            </Text>
          ) : null}
        </View>
      </View>

      {form.formError ? <AuthNotice message={form.formError} /> : null}
    </View>
  );
}

function SignupFields({
  form,
  usernameRef,
  passwordRef,
  compact,
}: {
  form: SignupForm;
  usernameRef: SignupFormRefs['usernameRef'];
  passwordRef: SignupFormRefs['passwordRef'];
  compact: boolean;
}) {
  if (form.succeeded) {
    return <AuthNotice message="Account created. Opening Fix-It…" tone="success" />;
  }

  // Fields + inline error; the CTA lives in the parent so it can stay mounted.
  return (
    <View className={compact ? 'gap-[16px]' : 'gap-[32px]'}>
      <View className={compact ? 'gap-[16px]' : 'gap-[24px]'}>
        <AuthFormField
          label="Email"
          value={form.email}
          onChangeText={form.onEmailChange}
          error={form.errors.email}
          placeholder="you@example.com"
          icon="email-outline"
          autoComplete="email"
          textContentType="emailAddress"
          keyboardType="email-address"
          autoCapitalize="none"
          autoCorrect={false}
          returnKeyType="next"
          blurOnSubmit={false}
          editable={!form.submitting}
          onSubmitEditing={() => usernameRef.current?.focus()}
        />

        <AuthFormField
          ref={usernameRef}
          label="Username"
          value={form.username}
          onChangeText={form.onUsernameChange}
          error={form.errors.username}
          placeholder="yourname"
          icon="account-outline"
          autoComplete="username"
          textContentType="username"
          autoCapitalize="none"
          autoCorrect={false}
          returnKeyType="next"
          blurOnSubmit={false}
          editable={!form.submitting}
          onSubmitEditing={() => passwordRef.current?.focus()}
        />

        <AuthPasswordField
          ref={passwordRef}
          label="Password"
          value={form.password}
          onChangeText={form.onPasswordChange}
          error={form.errors.password}
          placeholder="At least 8 characters"
          autoComplete="new-password"
          textContentType="newPassword"
          returnKeyType="done"
          editable={!form.submitting}
          onSubmitEditing={() => void form.handleSubmit()}
        />
      </View>

      {form.formError ? <AuthNotice message={form.formError} /> : null}
    </View>
  );
}
