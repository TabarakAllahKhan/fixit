import { useCallback, useEffect, useRef, useState } from 'react';
import {
  BackHandler,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { Stack, useFocusEffect, useRouter } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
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
import Svg, { Path } from 'react-native-svg';
import { SafeAreaView } from '@/components/auth/AnimatedView';
import { AuthFormField, AuthPasswordField } from '@/components/auth/AuthFormField';
import { AuthLogoAnimation } from '@/components/auth/AuthLogoAnimation';
import { AuthNotice } from '@/components/auth/AuthNotice';
import { AuthSubmitButton } from '@/components/auth/AuthSubmitButton';
import type { AuthTextInputRef } from '@/components/auth/AuthTextField';
import { ResetCodeInput } from '@/components/auth/ResetCodeInput';
import { SoftGlow } from '@/components/auth/SoftGlow';
import { authMotion, colors, shadows } from '@/constants/theme';
import { useForgotPasswordForm, type ForgotPasswordForm } from '@/hooks/useForgotPasswordForm';
import { useKeyboardVisible } from '@/hooks/useKeyboardVisible';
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

const pressedStyle = ({ pressed }: { pressed: boolean }) => ({ opacity: pressed ? 0.6 : 1 });

/**
 * Forgot password (approved Penpot "Forgot — 01"–"05"): one route whose four
 * steps are local state, so email, code and password never reach a URL.
 * Entrance and step changes reuse the auth motion, static under reduced motion.
 */
export function ForgotPasswordScreen() {
  const router = useRouter();
  const form = useForgotPasswordForm();
  const { step, goBack } = form;

  const reduceMotion = useReducedMotion();
  const compact = useKeyboardVisible() && step !== 'done';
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

  // A new step starts with the keyboard closed.
  useEffect(() => {
    Keyboard.dismiss();
  }, [step]);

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

  const copy = COPY[step];
  const sheetSpacing = compact
    ? 'gap-[16px] py-[24px]'
    : step === 'code'
      ? 'gap-[16px] pb-[40px] pt-[24px]'
      : 'gap-[24px] pb-[40px] pt-[32px]';

  return (
    <View className="flex-1 overflow-hidden bg-background">
      {/* The iOS swipe would drop the whole flow, so it works only where Back leaves it. */}
      <Stack.Screen options={{ gestureEnabled: step === 'email' || step === 'done' }} />
      <SoftGlow size={160} color={colors.accentSoft} className="-right-[57px] -top-[88px]" />
      <SafeAreaView edges={['top', 'left', 'right']} className="flex-1">
        <View className="h-[56px] flex-row items-center gap-[8px] pl-[8px] pr-[24px]">
          {step === 'done' ? (
            <View className="h-[48px] w-[48px]" />
          ) : (
            <Pressable
              onPress={() => {
                if (!goBack()) leave();
              }}
              accessibilityRole="button"
              accessibilityLabel={BACK_LABEL[step]}
              android_ripple={{ color: colors.brandSoft, borderless: true }}
              className="h-[48px] w-[48px] items-center justify-center rounded-full"
            >
              <Ionicons name="chevron-back" size={24} color={colors.textPrimary} />
            </Pressable>
          )}
          <View className="h-[36px] w-[36px]">
            <AuthLogoAnimation size={36} />
          </View>
        </View>

        <KeyboardAvoidingView className="flex-1" behavior={Platform.OS === 'android' ? 'padding' : undefined}>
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
              <Animated.View style={titleStyle}>
                <Animated.View layout={layoutTransition}>
                  <View className={`px-[24px] ${compact ? 'py-[16px]' : short ? 'pb-[24px] pt-[16px]' : 'py-[32px]'}`}>
                    <Animated.View key={`heading-${step}`} entering={headingFade}>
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
                      <Animated.View key={`step-${step}`} entering={fieldsFade}>
                        <View className={`px-[24px] ${sheetSpacing}`}>
                          {step === 'email' ? <EmailStep form={form} onLeave={leave} /> : null}
                          {step === 'code' ? <CodeStep form={form} compact={compact} /> : null}
                          {step === 'password' ? <PasswordStep form={form} /> : null}
                          {step === 'done' ? <DoneStep onLeave={leave} /> : null}
                        </View>
                      </Animated.View>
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

function EmailStep({ form, onLeave }: { form: ForgotPasswordForm; onLeave: () => void }) {
  const sending = form.pending === 'send';
  const locked = sending || form.unavailable;

  return (
    <>
      <View className={locked ? 'opacity-60' : ''}>
        <AuthFormField
          label="Email"
          value={form.email}
          onChangeText={form.onEmailChange}
          error={form.emailError}
          placeholder="you@example.com"
          icon="email-outline"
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
      {form.formError ? <AuthNotice message={form.formError} /> : null}
      <AuthSubmitButton
        label="Send code"
        loadingLabel="Sending code…"
        loading={sending}
        disabled={form.unavailable}
        onPress={() => void form.sendCode()}
      />
      {form.unavailable ? (
        <Pressable
          onPress={onLeave}
          accessibilityRole="button"
          style={pressedStyle}
          className="min-h-[44px] items-center justify-center"
        >
          <Text className="font-manrope-semibold text-body text-brand">Back to log in</Text>
        </Pressable>
      ) : null}
    </>
  );
}

function CodeStep({ form, compact }: { form: ForgotPasswordForm; compact: boolean }) {
  const verifying = form.pending === 'verify';
  const invalid = form.formError === INVALID_CODE_MESSAGE;

  return (
    <>
      <View className="min-h-[44px] flex-row items-center justify-between gap-[8px]">
        <Text numberOfLines={1} className="flex-1 font-manrope-semibold text-body text-primary">
          {form.email.trim().toLowerCase()}
        </Text>
        <Pressable
          onPress={() => void form.goBack()}
          accessibilityRole="button"
          style={pressedStyle}
          className="min-h-[44px] justify-center"
        >
          <Text className="font-manrope-semibold text-body text-brand">Change email</Text>
        </Pressable>
      </View>

      <ResetCodeInput
        value={form.code}
        onChangeText={form.onCodeChange}
        onSubmitEditing={() => void form.submitCode()}
        error={invalid ? form.formError : null}
        editable={!verifying}
      />

      <View className="min-h-[44px] flex-row flex-wrap items-center justify-center gap-x-[8px]">
        <Text className="font-manrope-medium text-body text-secondary">{"Didn't get a code?"}</Text>
        {form.pending === 'resend' ? (
          <Text accessibilityLiveRegion="polite" className="font-manrope-semibold text-body text-secondary">
            Sending…
          </Text>
        ) : form.resendSeconds > 0 ? (
          <Text className="font-manrope-semibold text-body text-primary">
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
              className={`font-manrope-semibold text-body ${form.canResend ? 'text-brand' : 'text-secondary'}`}
            >
              Resend code
            </Text>
          </Pressable>
        )}
      </View>

      {form.formError && !invalid ? <AuthNotice message={form.formError} /> : null}

      <AuthSubmitButton
        label="Continue"
        loadingLabel="Checking code…"
        loading={verifying}
        disabled={!form.canContinue}
        onPress={() => void form.submitCode()}
      />

      {form.formError || verifying || compact ? null : (
        <AuthNotice
          tone="success"
          message={
            form.resent
              ? 'If an account exists for that email, we sent a code. Only the newest code works.'
              : 'If an account exists for that email, we sent a code. It expires in 15 minutes.'
          }
        />
      )}
    </>
  );
}

function PasswordStep({ form }: { form: ForgotPasswordForm }) {
  const confirmationRef = useRef<AuthTextInputRef>(null);
  const resetting = form.pending === 'reset';

  return (
    <>
      <View className={resetting ? 'opacity-60' : ''}>
        <AuthPasswordField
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
      </View>
      <View className={resetting ? 'opacity-60' : ''}>
        <AuthPasswordField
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
      </View>
      {form.formError ? <AuthNotice message={form.formError} /> : null}
      <AuthSubmitButton
        label="Reset password"
        loadingLabel="Resetting password…"
        loading={resetting}
        onPress={() => void form.submitPassword()}
      />
    </>
  );
}

function DoneStep({ onLeave }: { onLeave: () => void }) {
  return (
    <>
      <View className="h-[80px] w-[80px] items-center justify-center self-center rounded-pill bg-brand-soft">
        <Svg width={36} height={26} viewBox="-2 -2 36 26">
          <Path
            d="M0 12L10 22L32 0"
            fill="none"
            stroke={colors.brandPressed}
            strokeWidth={4}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </Svg>
      </View>
      <Text accessibilityLiveRegion="polite" className="text-center font-manrope-medium text-body-lg text-primary">
        Log in with your new password to continue.
      </Text>
      <AuthSubmitButton label="Back to log in" loadingLabel="Back to log in" onPress={onLeave} />
    </>
  );
}
