import { useCallback, useEffect, useRef, useState } from 'react';
import {
  BackHandler,
  Keyboard,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { Stack, useFocusEffect, useRouter } from 'expo-router';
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
import { AuthBackdrop } from '@/components/auth/AuthBackdrop';
import { AuthIcon } from '@/components/auth/AuthIcon';
import type { AuthTextInputRef } from '@/components/auth/AuthTextField';
import { BlueAuthBanner, BlueAuthField, BlueAuthPasswordField } from '@/components/auth/BlueAuthField';
import { BlueSubmitButton } from '@/components/auth/BlueSubmitButton';
import { FocusedStatusBar } from '@/components/auth/FocusedStatusBar';
import { ForgotTileIcon, type ForgotTileKind } from '@/components/auth/ForgotTileIcon';
import { PasswordStrengthMeter } from '@/components/auth/PasswordStrengthMeter';
import { ResetCodeInput } from '@/components/auth/ResetCodeInput';
import { ResetDoneView } from '@/components/auth/ResetDoneView';
import { authColors, authMotion, authShadows } from '@/constants/theme';
import { useAuth } from '@/context/AuthContext';
import { useForgotPasswordForm,type ForgotPasswordForm } from '@/hooks/useForgotPasswordForm';
import { useKeyboardReveal } from '@/hooks/useKeyboardReveal';
import { INVALID_CODE_MESSAGE, formatCountdown, type ResetStep } from '@/lib/password-reset';

/** Same threshold as the Login / Signup screen. */
const SHORT_VIEWPORT = 700;
const EASE_OUT = Easing.out(Easing.cubic);

/** Layout-only: lets the animated sheet wrapper fill the rest of the screen. */
const styles = StyleSheet.create({ grow: { flexGrow: 1 } });

const COPY: Record<ResetStep, { title: string; subtitle: string }> = {
  email: { title: 'Reset password', subtitle: "We'll email you a 6-digit code to reset it." },
  code: { title: 'Check your email', subtitle: 'Enter the 6-digit code from your email.' },
  password: { title: 'New password', subtitle: 'Choose a new password for your account.' },
  done: { title: 'Password reset', subtitle: 'Your password has been changed.' },
};

const BACK_LABEL: Record<ResetStep, string> = {
  email: 'Back to log in',
  code: 'Back to email',
  password: 'Back to code',
  done: 'Back to log in',
};

const TILE: Record<Exclude<ResetStep, 'done'>, ForgotTileKind> = { email: 'lock', code: 'mail', password: 'key' };
const STEP_NUMBER: Record<Exclude<ResetStep, 'done'>, 1 | 2 | 3> = { email: 1, code: 2, password: 3 };

/**
 * Distance from the top of the blue area to the top of the sheet (the mockup's
 * `.au-sheet` top of 268, or 252 on the code step, minus its 56 status area).
 */
const SHEET_OFFSET: Record<Exclude<ResetStep, 'done'>, number> = { email: 212, code: 196, password: 212 };
const SHEET_TOP_PADDING: Record<Exclude<ResetStep, 'done'>, string> = {
  email: 'pt-[26px]',
  code: 'pt-[20px]',
  password: 'pt-[22px]',
};

const pressedStyle = ({ pressed }: { pressed: boolean }) => ({ opacity: pressed ? 0.6 : 1 });

type Reveal = ReturnType<typeof useKeyboardReveal>;

/**
 * Forgot password (approved mockup `forgot.html`, 2026-12-15): one route whose
 * four steps are local state, so email, code and password never reach a URL.
 * Entrance and step changes reuse the auth motion, static under reduced motion.
 */
export function ForgotPasswordScreen() {
  const router = useRouter();
  const { signIn } = useAuth();
  const form = useForgotPasswordForm(signIn);
  const { step, goBack } = form;

  const reduceMotion = useReducedMotion();
  const { areaRef, scrollRef, buttonRef, overlap, onScroll, reveal, focusField, reset: resetKeyboard } = useKeyboardReveal();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const short = height < SHORT_VIEWPORT;

  const titleIn = useSharedValue(reduceMotion ? 1 : 0);
  const sheetIn = useSharedValue(reduceMotion ? 1 : 0);
  /** True once the first step is left, so cross-fades never replay the entrance. */
  const [moved, setMoved] = useState(false);
  if (!moved && step !== 'email') setMoved(true);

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

  // A new step starts with the keyboard closed and the sheet at the top: the
  // focused field of the old step is gone, so no keyboard-hide event may follow.
  useEffect(() => {
    Keyboard.dismiss();
    resetKeyboard();
  }, [step, resetKeyboard]);

  // Android Back moves one step; with no earlier step the default pop returns to Login.
  useFocusEffect(
    useCallback(() => {
      const subscription = BackHandler.addEventListener('hardwareBackPress', () => goBack());
      return () => subscription.remove();
    }, [goBack]),
  );

  const titleStyle = useAnimatedStyle(() => ({
    opacity: titleIn.value,
    transform: [{ translateY: authMotion.title.offset * (1 - titleIn.value) }],
  }));
  const sheetStyle = useAnimatedStyle(() => ({
    opacity: sheetIn.value,
    transform: [{ translateY: authMotion.sheet.offset * (1 - sheetIn.value) }],
  }));
  const animateStep = moved && !reduceMotion;
  const layoutTransition = reduceMotion
    ? undefined
    : LinearTransition.duration(authMotion.layout.duration).easing(EASE_OUT);
  const headingFade = animateStep ? FadeIn.duration(authMotion.heading.duration).easing(EASE_OUT) : undefined;
  const fieldsFade = animateStep ? FadeIn.duration(authMotion.fields.duration).easing(EASE_OUT) : undefined;

  function leave() {
    if (router.canGoBack()) router.back();
    else router.replace('/login');
  }

  // The iOS swipe would drop the whole flow, so it works only where Back leaves it.
  const screenOptions = <Stack.Screen options={{ gestureEnabled: step === 'email' || step === 'done' }} />;

  if (step === 'done') {
    return (
      <>
        {screenOptions}
        <ResetDoneView onLeave={leave} />
      </>
    );
  }

  const copy = COPY[step];

  return (
    <View className="flex-1 overflow-hidden bg-auth-brand" style={{ paddingTop: insets.top + 10 }}>
      {screenOptions}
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
              <View style={short ? undefined : { minHeight: SHEET_OFFSET[step] }}>
                <View className="px-[20px] pt-[8px]">
                  <View className="flex-row items-center gap-[10px]">
                    <Pressable
                      onPress={() => {
                        if (!goBack()) leave();
                      }}
                      accessibilityRole="button"
                      accessibilityLabel={BACK_LABEL[step]}
                      android_ripple={{ color: authColors.brandSoft, borderless: true }}
                      className="h-[44px] w-[44px] items-center justify-center rounded-[14px] border border-auth-surface/25 bg-auth-surface/[0.16]"
                    >
                      <AuthIcon name="back" color={authColors.onBrand} size={24} />
                    </Pressable>
                    <StepBar current={STEP_NUMBER[step]} />
                  </View>
                </View>

                <View className={`px-[24px] pt-[24px] ${short ? 'pb-[20px]' : ''}`}>
                  <Animated.View key={`heading-${step}`} entering={headingFade}>
                    <View className="flex-row items-center gap-[14px]">
                      <View
                        className="h-[60px] w-[60px] items-center justify-center rounded-[18px] bg-auth-surface"
                        style={authShadows.tile}
                      >
                        <ForgotTileIcon kind={TILE[step]} />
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
              </View>
            </Animated.View>

            <Animated.View style={[styles.grow, sheetStyle]}>
              <View
                className={`grow rounded-t-[30px] bg-auth-surface px-[24px] ${SHEET_TOP_PADDING[step]}`}
                style={[
                  authShadows.sheet,
                  // White all the way behind the keyboard, so no blue shows.
                  { paddingBottom: overlap ? overlap + 24 : Math.max(40, insets.bottom + 6) },
                ]}
              >
                <Animated.View key={`step-${step}`} entering={fieldsFade} layout={layoutTransition}>
                  {step === 'email' ? (
                    <EmailStep form={form} onLeave={leave} onFieldFocus={focusField} buttonRef={buttonRef} />
                  ) : null}
                  {step === 'code' ? <CodeStep form={form} onFieldFocus={focusField} buttonRef={buttonRef} /> : null}
                  {step === 'password' ? (
                    <PasswordStep form={form} onFieldFocus={focusField} buttonRef={buttonRef} />
                  ) : null}
                </Animated.View>
              </View>
            </Animated.View>
          </View>
        </ScrollView>
      </View>
    </View>
  );
}

interface RevealProps {
  /** `isLast` keeps the submit button visible above the keyboard too. */
  onFieldFocus: (isLast: boolean) => void;
  buttonRef: Reveal['buttonRef'];
}

/** Glass "Step n of 3" bar (`.steps`). */
function StepBar({ current }: { current: 1 | 2 | 3 }) {
  return (
    <View
      accessible
      accessibilityLabel={`Step ${current} of 3`}
      className="h-[48px] flex-1 flex-row items-center justify-between rounded-[16px] border border-auth-surface/[0.22] bg-auth-surface/[0.16] px-[16px]"
    >
      <Text className="font-manrope-bold text-[13px] leading-[18px] text-on-brand">{`Step ${current} of 3`}</Text>
      <View className="flex-row gap-[4px]">
        {[1, 2, 3].map((segment) => (
          <View
            key={segment}
            className={`h-[6px] w-[24px] rounded-[3px] ${segment <= current ? 'bg-auth-surface' : 'bg-auth-surface/[0.28]'}`}
          />
        ))}
      </View>
    </View>
  );
}

/** Inline note under the CTA: green when a code was sent, grey for the "newest code" hint. */
function SheetNote({ tone, message }: { tone: 'success' | 'neutral'; message: string }) {
  const success = tone === 'success';
  return (
    <View
      className={`mt-[14px] flex-row items-start gap-[10px] rounded-[14px] px-[14px] py-[12px] ${
        success ? 'bg-auth-success-soft' : 'bg-auth-background'
      }`}
    >
      <View className="mt-[1px]">
        <AuthIcon
          name={success ? 'check' : 'mail'}
          color={success ? authColors.success : authColors.textSecondary}
        />
      </View>
      <Text
        className={`flex-1 font-manrope-semibold text-[13px] leading-[19px] ${
          success ? 'text-auth-success' : 'text-auth-text-secondary'
        }`}
      >
        {message}
      </Text>
    </View>
  );
}

const NEXT_STEPS = [
  { title: 'We email you a 6-digit code', detail: 'Check your inbox and spam folder' },
  { title: 'Enter the code here', detail: 'It expires in 15 minutes' },
  { title: 'Choose a new password', detail: 'Then log in with it' },
] as const;

function EmailStep({
  form,
  onLeave,
  onFieldFocus,
  buttonRef,
}: { form: ForgotPasswordForm; onLeave: () => void } & RevealProps) {
  const sending = form.pending === 'send';
  const locked = sending || form.unavailable;

  return (
    <View>
      <View className={locked ? 'opacity-60' : ''}>
        <BlueAuthField
          onFocus={() => onFieldFocus(true)}
          label="Email"
          value={form.email}
          onChangeText={form.onEmailChange}
          error={form.emailError}
          placeholder="you@example.com"
          icon="mail"
          autoComplete="email"
          textContentType="emailAddress"
          keyboardType="email-address"
          autoCapitalize="none"
          autoCorrect={false}
          returnKeyType="send"
          editable={!locked}
          onSubmitEditing={() => void form.sendCode()}
        />
      </View>
      {form.formError ? <BlueAuthBanner message={form.formError} /> : null}
      <View ref={buttonRef} collapsable={false} className="mt-[22px]">
        <BlueSubmitButton
          label="Send code"
          loadingLabel="Sending code…"
          loading={sending}
          disabled={form.unavailable}
          onPress={() => void form.sendCode()}
        />
      </View>

      <Pressable
        onPress={onLeave}
        accessibilityRole="button"
        accessibilityLabel="Back to log in"
        style={pressedStyle}
        className="mt-[3px] min-h-[44px] items-center justify-center"
      >
        <Text className="text-center font-manrope-semibold text-[13.5px] leading-[18px] text-auth-text-muted">
          {'Remembered it? '}
          <Text className="font-manrope-bold text-auth-brand">Back to log in</Text>
        </Text>
      </Pressable>

      <View className="mt-[11px] rounded-[20px] bg-auth-background p-[16px]">
        <Text className="mb-[4px] font-manrope-bold text-[11px] uppercase leading-[15px] tracking-[0.88px] text-auth-text-muted">
          What happens next
        </Text>
        {NEXT_STEPS.map((item, index) => (
          <View key={item.title} className="flex-row items-center gap-[12px] py-[8px]">
            <View className="h-[32px] w-[32px] items-center justify-center rounded-[10px] bg-auth-brand-soft">
              <Text className="font-manrope-bold text-[14px] leading-[18px] text-auth-brand-pressed">{index + 1}</Text>
            </View>
            <View className="flex-1">
              <Text className="font-manrope-bold text-[14px] leading-[20px] text-auth-text">{item.title}</Text>
              <Text className="mt-[2px] font-manrope-semibold text-[12.5px] leading-[17px] text-auth-text-muted">
                {item.detail}
              </Text>
            </View>
          </View>
        ))}
      </View>
    </View>
  );
}

function CodeStep({ form, onFieldFocus, buttonRef }: { form: ForgotPasswordForm } & RevealProps) {
  const verifying = form.pending === 'verify';
  const invalid = form.formError === INVALID_CODE_MESSAGE;

  return (
    <View>
      <View className="min-h-[44px] flex-row items-center justify-between gap-[8px]">
        <Text numberOfLines={1} className="flex-1 font-manrope-bold text-[15px] leading-[20px] text-auth-text">
          {form.email.trim().toLowerCase()}
        </Text>
        <Pressable
          onPress={() => void form.goBack()}
          accessibilityRole="button"
          style={pressedStyle}
          className="min-h-[44px] justify-center"
        >
          <Text className="font-manrope-bold text-[14px] leading-[19px] text-auth-brand">Change email</Text>
        </Pressable>
      </View>

      <View className="mt-[16px]">
        <ResetCodeInput
          value={form.code}
          onChangeText={form.onCodeChange}
          onSubmitEditing={() => void form.submitCode()}
          onFocus={() => onFieldFocus(true)}
          error={invalid ? form.formError : null}
          editable={!verifying}
        />
      </View>

      <View className="mt-[6px] min-h-[44px] flex-row flex-wrap items-center justify-center gap-x-[8px]">
        <Text className="font-manrope-semibold text-[14px] leading-[19px] text-auth-text-secondary">
          {"Didn't get a code?"}
        </Text>
        {form.pending === 'resend' ? (
          <Text
            accessibilityLiveRegion="polite"
            className="font-manrope-bold text-[14px] leading-[19px] text-auth-text-secondary"
          >
            Sending…
          </Text>
        ) : form.resendSeconds > 0 ? (
          <Text
            className="font-manrope-bold text-[14px] leading-[19px] text-auth-text"
            style={{ fontVariant: ['tabular-nums'] }}
          >
            {`Resend in ${formatCountdown(form.resendSeconds)}`}
          </Text>
        ) : (
          <Pressable
            onPress={() => void form.resendCode()}
            disabled={!form.canResend}
            accessibilityRole="button"
            accessibilityState={{ disabled: !form.canResend }}
            style={pressedStyle}
            className="min-h-[44px] justify-center"
          >
            <Text
              className={`font-manrope-bold text-[14px] leading-[19px] ${
                form.canResend ? 'text-auth-brand' : 'text-auth-text-secondary'
              }`}
            >
              Resend code
            </Text>
          </Pressable>
        )}
      </View>

      {form.formError && !invalid ? <BlueAuthBanner message={form.formError} /> : null}

      <View ref={buttonRef} collapsable={false} className="mt-[8px]">
        <BlueSubmitButton
          label="Continue"
          loadingLabel="Checking code…"
          loading={verifying}
          disabled={!form.canContinue}
          onPress={() => void form.submitCode()}
        />
      </View>

      {invalid ? (
        <SheetNote tone="neutral" message="Only the newest code works. A new code replaces the old one." />
      ) : form.formError || verifying ? null : (
        <SheetNote
          tone="success"
          message={
            form.resent
              ? 'If an account exists for that email, we sent a code. Only the newest code works.'
              : 'If an account exists for that email, we sent a code. It expires in 15 minutes.'
          }
        />
      )}
    </View>
  );
}

function PasswordStep({ form, onFieldFocus, buttonRef }: { form: ForgotPasswordForm } & RevealProps) {
  const confirmationRef = useRef<AuthTextInputRef>(null);
  const resetting = form.pending === 'reset';
  // Live hint only; the app still checks the match on submit.
  const matches =
    form.confirmation.length > 0 && form.confirmation === form.password && !form.confirmationError;

  return (
    <View>
      <View className={resetting ? 'opacity-60' : ''}>
        <BlueAuthPasswordField
          onFocus={() => onFieldFocus(false)}
          label="New password"
          value={form.password}
          onChangeText={form.onPasswordChange}
          error={form.passwordError}
          placeholder="At least 8 characters"
          autoComplete="new-password"
          textContentType="newPassword"
          returnKeyType="next"
          blurOnSubmit={false}
          editable={!resetting}
          onSubmitEditing={() => confirmationRef.current?.focus()}
        />
        <PasswordStrengthMeter password={form.password} />
      </View>
      <View className={`mt-[16px] ${resetting ? 'opacity-60' : ''}`}>
        <BlueAuthPasswordField
          onFocus={() => onFieldFocus(true)}
          ref={confirmationRef}
          label="Confirm new password"
          value={form.confirmation}
          onChangeText={form.onConfirmationChange}
          error={form.confirmationError}
          placeholder="Re-enter new password"
          autoComplete="new-password"
          textContentType="newPassword"
          returnKeyType="done"
          editable={!resetting}
          onSubmitEditing={() => void form.submitPassword()}
        />
        {matches ? (
          <View accessibilityLiveRegion="polite" className="mt-[6px] flex-row items-center gap-[6px]">
            <AuthIcon name="check" color={authColors.success} size={16} strokeWidth={2.2} />
            <Text className="font-manrope-bold text-[12.5px] leading-[17px] text-auth-success">Passwords match</Text>
          </View>
        ) : null}
      </View>
      {form.formError ? <BlueAuthBanner message={form.formError} /> : null}
      <View ref={buttonRef} collapsable={false} className="mt-[14px]">
        <BlueSubmitButton
          label="Reset password"
          loadingLabel="Resetting password…"
          loading={resetting}
          onPress={() => void form.submitPassword()}
        />
      </View>
    </View>
  );
}
