import { useEffect, useState } from 'react';
import {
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
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AccountCreatedView } from '@/components/auth/AccountCreatedView';
import { AppIconImage } from '@/components/auth/AppIconImage';
import { AuthBackdrop } from '@/components/auth/AuthBackdrop';
import { BlueAuthBanner, BlueAuthField, BlueAuthPasswordField } from '@/components/auth/BlueAuthField';
import { BlueSubmitButton } from '@/components/auth/BlueSubmitButton';
import { FocusedStatusBar } from '@/components/auth/FocusedStatusBar';
import { PasswordStrengthMeter } from '@/components/auth/PasswordStrengthMeter';
import { authMotion, authShadows } from '@/constants/theme';
import { useKeyboardReveal } from '@/hooks/useKeyboardReveal';
import { useLoginForm, type LoginForm, type LoginFormRefs } from '@/hooks/useLoginForm';
import { useSignupForm, type SignupForm, type SignupFormRefs } from '@/hooks/useSignupForm';
import { normalizeUsername, validateEmail, validateUsername } from '@/lib/auth-validation';
export type AuthMode = 'login' | 'signup';

/** Below this window height the title block tightens (e.g. 360 × 640, 375 × 667). */
const SHORT_VIEWPORT = 700;
const EASE_OUT = Easing.out(Easing.cubic);

/** Layout-only: lets the animated sheet wrapper fill the rest of the screen. */
const styles = StyleSheet.create({ grow: { flexGrow: 1 } });

const COPY = {
  login: { title: 'Welcome back', subtitle: 'Log in to continue your diagnoses.' },
  signup: { title: 'Create your account', subtitle: 'Set up your Fix-It account to get started.' },
} as const;

interface Props {
  /** Form shown on open: `/login` → login, `/signup` → signup. */
  initialMode: AuthMode;
}

/**
 * Shared Login / Signup screen (approved mockup `auth-combined.html`, screens
 * 2–4; motion from Penpot "Auth — 05 Motion Spec").
 *
 * Both forms' state lives in their hooks for the whole visit. The links under
 * the button ("Create an account" / "Already have an account? Log in") switch
 * form in place, cross-fading the sheet contents; the title area and sheet
 * stay mounted. Entrance: title 0–220ms, then the sheet rises 36 → 0 over
 * 180–480ms, all on the UI thread and skipped under reduced motion.
 */
export function AuthFormScreen({ initialMode }: Props) {
  const router = useRouter();
  const { refs: loginRefs, ...login } = useLoginForm();
  const { refs: signupRefs, ...signup } = useSignupForm();
  const [mode, setMode] = useState<AuthMode>(initialMode);

  const reduceMotion = useReducedMotion();
  const { areaRef, scrollRef, buttonRef, overlap, onScroll, reveal, focusField } = useKeyboardReveal();
  const insets = useSafeAreaInsets();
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
  // Form switch = local state only (no navigation, the title area stays mounted).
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

  const cta =
    mode === 'login'
      ? { label: 'Log in', loadingLabel: 'Logging in…', loading: login.submitting, submit: login.handleSubmit }
      : { label: 'Create account', loadingLabel: 'Creating account…', loading: signup.submitting, submit: signup.handleSubmit };


  if (mode === 'signup' && signup.succeeded) {
    return <AccountCreatedView username={normalizeUsername(signup.username)} />;
  }

  const copy = mode === 'login' ? COPY.login : COPY.signup;
  // The keyboard never changes this layout; the screen only scrolls.
  // A minimum, not a fixed height: larger text or a narrow screen wraps the subtitle
  // onto more lines, and the sheet must move down instead of covering it.
  const titleBox = short ? 'pb-[20px] pt-[16px]' : 'min-h-[120px] pb-[24px] pt-[16px]';

  return (
    <View className="flex-1 overflow-hidden bg-auth-brand" style={{ paddingTop: insets.top + 10 }}>
      <FocusedStatusBar />
      <AuthBackdrop />

      <View ref={areaRef} collapsable={false} className="flex-1">
        <ScrollView
          ref={scrollRef}
          className="flex-1"
          contentContainerClassName="grow"
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
          onScroll={onScroll}
          scrollEventThrottle={16}
          onContentSizeChange={reveal}
          bounces={false}
          overScrollMode="never"
          showsVerticalScrollIndicator={false}
        >
          <View className="w-full max-w-[480px] grow self-center">
            {/* Animated.View carries only animated styles; layout and colors
                live on the plain className Views inside (see AnimatedView.ts). */}
            <Animated.View style={titleStyle}>
                <View className={`px-[24px] ${titleBox}`}>
                  <Animated.View key={`heading-${copy.title}`} entering={headingFade}>
                    <View className="flex-row items-center gap-[14px]">
                      <View
                        className="h-[60px] w-[60px] items-center justify-center rounded-[18px] bg-auth-surface"
                        style={authShadows.tile}
                      >
                        <AppIconImage size={46} radius={11} />
                      </View>
                      <View className="flex-1">
                        <Text
                          accessibilityRole="header"
                          className="font-manrope-bold text-[26px] leading-[30px] tracking-[-0.52px] text-on-brand"
                        >
                          {copy.title}
                        </Text>
                        <Text className="mt-[4px] font-manrope-medium text-[14px] leading-[19px] text-on-brand/90">
                          {copy.subtitle}
                        </Text>
                      </View>
                    </View>
                  </Animated.View>
                </View>
            </Animated.View>

            <Animated.View style={[styles.grow, sheetStyle]}>
                <View
                  className={`grow rounded-t-[30px] bg-auth-surface px-[24px] ${
                    mode === 'signup' ? 'pt-[22px]' : 'pt-[26px]'
                  }`}
                  style={[
                    authShadows.sheet,
                    // White all the way behind the keyboard, so no blue shows.
                    { paddingBottom: overlap ? overlap + 24 : Math.max(40, insets.bottom + 6) },
                  ]}
                >
                  <Animated.View key={`fields-${mode}`} entering={fieldsFade} layout={layoutTransition}>
                    {mode === 'login' ? (
                      <LoginFields
                        form={login}
                        passwordRef={loginRefs.passwordRef}
                        onFieldFocus={focusField}
                        onForgotPassword={() => router.navigate('/forgot-password')}
                      />
                    ) : (
                      <SignupFields
                        form={signup}
                        usernameRef={signupRefs.usernameRef}
                        passwordRef={signupRefs.passwordRef}
                        onFieldFocus={focusField}
                      />
                    )}
                  </Animated.View>

                  {/* The CTA stays mounted across tabs and glides to its new
                      position (240ms) while the fields above cross-fade. */}
                  <Animated.View layout={layoutTransition}>
                    <View
                      ref={buttonRef}
                      collapsable={false}
                      className={mode === 'signup' ? 'mt-[10px]' : 'mt-[22px]'}
                    >
                      <BlueSubmitButton
                        label={cta.label}
                        loadingLabel={cta.loadingLabel}
                        loading={cta.loading}
                        onPress={() => void cta.submit()}
                      />
                    </View>
                  </Animated.View>

                  <Animated.View layout={layoutTransition}>
                    <Pressable
                      onPress={() => changeMode(mode === 'login' ? 'signup' : 'login')}
                      accessibilityRole="button"
                      accessibilityLabel={mode === 'login' ? 'Create an account' : 'Log in to an existing account'}
                      className="mt-[3px] min-h-[44px] items-center justify-center"
                    >
                      <Text className="text-center font-manrope-semibold text-[13.5px] leading-[18px] text-auth-text-muted">
                        {mode === 'login' ? 'New to Fix-It? ' : 'Already have an account? '}
                        <Text className="font-manrope-bold text-auth-brand">
                          {mode === 'login' ? 'Create an account' : 'Log in'}
                        </Text>
                      </Text>
                    </Pressable>
                  </Animated.View>
                </View>
            </Animated.View>
          </View>
        </ScrollView>
      </View>
    </View>
  );
}
function LoginFields({
  form,
  passwordRef,
  onFieldFocus,
  onForgotPassword,
}: {
  form: LoginForm;
  onFieldFocus: (isLast: boolean) => void;
  passwordRef: LoginFormRefs['passwordRef'];
  onForgotPassword: () => void;
}) {
  // Fields + inline error; the CTA lives in the parent so it can stay mounted.
  return (
    <View>
      <View className="gap-[16px]">
        <BlueAuthField
          onFocus={() => onFieldFocus(false)}
          label="Email or username"
          value={form.identifier}
          onChangeText={form.onIdentifierChange}
          error={form.errors.identifier}
          placeholder="Enter email or username"
          icon="user"
          // No autofill dropdown: it opens over the form above the keyboard.
          autoComplete="off"
          importantForAutofill="no"
          textContentType="none"
          keyboardType="default"
          autoCapitalize="none"
          autoCorrect={false}
          returnKeyType="next"
          blurOnSubmit={false}
          editable={!form.submitting}
          onSubmitEditing={() => passwordRef.current?.focus()}
        />

        <BlueAuthPasswordField

          onFocus={() => onFieldFocus(true)}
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
          labelAccessory={
            // 44dp target that keeps the mockup's 18dp label line.
            <Pressable
              onPress={onForgotPassword}
              accessibilityRole="button"
              accessibilityLabel="Forgot password"
              accessibilityHint="Opens password reset"
              hitSlop={{ left: 8, right: 8 }}
              style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}
              className="-my-[13px] min-h-[44px] justify-center"
            >
              <Text className="font-manrope-bold text-[13px] leading-[18px] text-auth-brand">Forgot password?</Text>
            </Pressable>
          }
        />
      </View>

      {form.formError ? <BlueAuthBanner message={form.formError} /> : null}
    </View>
  );
}

function SignupFields({
  form,
  usernameRef,
  passwordRef,
  onFieldFocus,
}: {
  form: SignupForm;
  onFieldFocus: (isLast: boolean) => void;
  usernameRef: SignupFormRefs['usernameRef'];
  passwordRef: SignupFormRefs['passwordRef'];
}) {
  // Fields + inline error; the CTA lives in the parent so it can stay mounted.
  return (
    <View>
      <View className="gap-[16px]">
        <BlueAuthField
          onFocus={() => onFieldFocus(false)}
          label="Email"
          value={form.email}
          onChangeText={form.onEmailChange}
          error={form.errors.email}
          valid={validateEmail(form.email) === null}
          placeholder="you@example.com"
          icon="mail"
          // No autofill dropdown: it opens over the form above the keyboard.
          autoComplete="off"
          importantForAutofill="no"
          textContentType="none"
          keyboardType="email-address"
          autoCapitalize="none"
          autoCorrect={false}
          returnKeyType="next"
          blurOnSubmit={false}
          editable={!form.submitting}
          onSubmitEditing={() => usernameRef.current?.focus()}
        />

        <BlueAuthField

          onFocus={() => onFieldFocus(false)}
          ref={usernameRef}
          label="Username"
          value={form.username}
          onChangeText={form.onUsernameChange}
          error={form.errors.username}
          valid={validateUsername(form.username) === null}
          placeholder="yourname"
          icon="user"
          autoComplete="off"
          importantForAutofill="no"
          textContentType="none"
          autoCapitalize="none"
          autoCorrect={false}
          returnKeyType="next"
          blurOnSubmit={false}
          editable={!form.submitting}
          onSubmitEditing={() => passwordRef.current?.focus()}
        />

        <View>
          <BlueAuthPasswordField
            onFocus={() => onFieldFocus(true)}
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
          <PasswordStrengthMeter password={form.password} />
        </View>
      </View>

      {form.formError ? <BlueAuthBanner message={form.formError} /> : null}
    </View>
  );
}
