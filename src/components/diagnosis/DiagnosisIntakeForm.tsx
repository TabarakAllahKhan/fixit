import { useRef, useState, type ReactNode } from 'react';
import {
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  Text,
  View,
  type TextInputInstance,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Stack, useRouter, type Href } from 'expo-router';
import { StatusBarFade } from '@/components/appliances/DetailsHeader';
import { AuthBackdrop } from '@/components/auth/AuthBackdrop';
import { AuthIcon } from '@/components/auth/AuthIcon';
import { BlueAuthBanner } from '@/components/auth/BlueAuthField';
import { BlueSubmitButton } from '@/components/auth/BlueSubmitButton';
import { FocusedStatusBar } from '@/components/auth/FocusedStatusBar';
import { CommonIssues } from '@/components/diagnosis/CommonIssues';
import { IntakeField } from '@/components/diagnosis/IntakeField';
import { PressableScale } from '@/components/home/motion';
import { LottieIcon } from '@/components/profile/LottieIcon';
import { ScanStepper } from '@/components/scan/ScanStepper';
import { authColors } from '@/constants/theme';
import { useAuth } from '@/context/AuthContext';
import { useKeyboardScroll } from '@/hooks/useKeyboardScroll';
import { getApiErrorMessage } from '@/lib/api-error';
import { createDiagnosisSession } from '@/lib/diagnosis-api';
import {
  DIAGNOSIS_LIMITS,
  hasDiagnosisErrors,
  validateCreateDiagnosis,
  type DiagnosisFieldErrors,
} from '@/lib/diagnosis-validation';
import { getReadingState } from '@/lib/sticker-scan';
import { getSelectedStarter } from '@/lib/symptom-starters';
import type { CreateDiagnosisInput, DiagnosisIntakeInitialValues } from '@/types/diagnosis';

const EMPTY_ERRORS: DiagnosisFieldErrors = {};
const FALLBACK_ERROR = 'We could not start the diagnosis. Please try again.';

interface Props {
  /**
   * Prefilled identification, e.g. brand and model read from a sticker scan.
   * Every value stays editable so the user can correct it before submitting.
   */
  initialValues?: DiagnosisIntakeInitialValues;
}

/**
 * Manual diagnosis intake: brand and a problem description are required; the
 * model number and error code are optional. Works for any appliance type.
 */
export function DiagnosisIntakeForm({ initialValues }: Props) {
  const { accessToken } = useAuth();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const submittingRef = useRef(false);
  const modelRef = useRef<TextInputInstance>(null);
  const errorCodeRef = useRef<TextInputInstance>(null);
  const symptomRef = useRef<TextInputInstance>(null);
  const { containerRef, scrollRef, offset, measureOffset, keyboardOverlap, scrollToField, onFieldFocus, onFieldBlur } =
    useKeyboardScroll();
  const isIos = Platform.OS === 'ios';

  const [brand, setBrand] = useState(initialValues?.brand ?? '');
  const [modelNumber, setModelNumber] = useState(initialValues?.modelNumber ?? '');
  const fromSticker = initialValues?.fromSticker === true;
  // A filled-in reading still needs the user's check; the badge and hint follow
  // whether the field still holds the value read from the sticker.
  const brandReading = fromSticker
    ? getReadingState(initialValues?.brand, initialValues?.brandUnsure === true, brand)
    : null;
  const modelReading = fromSticker
    ? getReadingState(initialValues?.modelNumber, initialValues?.modelNumberUnsure === true, modelNumber)
    : null;
  // Backend scan advice; unsure fields carry their own warning instead.
  const scanNote =
    fromSticker && !initialValues?.brandUnsure && !initialValues?.modelNumberUnsure ? initialValues?.scanNote : null;
  const [errorCode, setErrorCode] = useState('');
  const [footerHeight, setFooterHeight] = useState(0);
  const [symptom, setSymptom] = useState(initialValues?.symptom ?? '');
  const [errors, setErrors] = useState<DiagnosisFieldErrors>(EMPTY_ERRORS);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  function clearError(field: keyof DiagnosisFieldErrors): void {
    setErrors((current) => (current[field] ? { ...current, [field]: undefined } : current));
    if (formError) setFormError(null);
  }

  async function handleSubmit(): Promise<void> {
    // The ref blocks a second submit before React re-renders the disabled button.
    if (submittingRef.current) return;

    setFormError(null);
    const input: CreateDiagnosisInput = { brand, modelNumber, errorCode, symptom };
    const nextErrors = validateCreateDiagnosis(input);
    setErrors(nextErrors);
    if (hasDiagnosisErrors(nextErrors)) return;

    submittingRef.current = true;
    setSubmitting(true);
    let navigated = false;

    try {
      const session = await createDiagnosisSession(accessToken, input);
      Keyboard.dismiss();
      navigated = true;
      // Replace so Back from the diagnosis does not resubmit this form.
      router.replace(`/diagnose/${encodeURIComponent(session.id)}` as Href);
    } catch (error) {
      setFormError(getApiErrorMessage(error, FALLBACK_ERROR));
    } finally {
      // After a successful replace the screen unmounts; keep the guard closed.
      if (!navigated) {
        submittingRef.current = false;
        setSubmitting(false);
      }
    }
  }

  // "Error code" picked with no code yet: point at the field, never fill it in.
  const errorCodeCue = getSelectedStarter(symptom) === 'error-code' && !errorCode.trim();

  return (
    <SafeAreaView className="flex-1 bg-auth-background" edges={['bottom', 'left', 'right']}>
      {/* Draws its own blue header; the saved-appliance form keeps the native one. */}
      <Stack.Screen options={{ headerShown: false }} />
      <FocusedStatusBar />
      <View ref={containerRef} className="flex-1" onLayout={measureOffset} collapsable={false}>
        <KeyboardAvoider ios={isIos} offset={offset} overlap={keyboardOverlap}>
          <ScrollView
            ref={scrollRef}
            className="flex-1"
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'none'}
            onLayout={scrollToField}
            onContentSizeChange={scrollToField}
            showsVerticalScrollIndicator={false}
            contentContainerStyle={{ paddingBottom: footerHeight }}
          >
            <View className="overflow-hidden px-[24px] pb-[52px]" style={{ paddingTop: insets.top + 9 }}>
              <AuthBackdrop glowAt={0.3} glowX={0.8} glowRadius={[300, 200]} glowOpacity={0.5} midStop={0.45} fadeAt={1} />
              <View className="flex-row items-center gap-[12px] pt-[8px]">
                <PressableScale
                  accessibilityRole="button"
                  accessibilityLabel="Go back"
                  onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
                  className="h-[44px] w-[44px] items-center justify-center rounded-[14px] border border-notify-glass-border bg-notify-glass"
                >
                  <AuthIcon name="back" color={authColors.onBrand} size={24} />
                </PressableScale>
                {fromSticker ? (
                  <View className="flex-1">
                    <ScanStepper current={2} tone="brand" />
                  </View>
                ) : null}
              </View>
              <View className="mt-[20px] flex-row items-center gap-[12px]">
                <LottieIcon name="orb" size={72} />
                <View className="min-w-0 flex-1">
                  <Text className="mb-[4px] font-manrope-bold text-[11px] leading-[14px] tracking-[1.1px] text-on-brand/80">
                    NEW DIAGNOSIS
                  </Text>
                  <Text
                    accessibilityRole="header"
                    className="font-manrope-bold text-[22px] leading-[27px] tracking-[-0.44px] text-on-brand"
                  >
                    What needs fixing?
                  </Text>
                  <Text className="mt-[4px] font-manrope text-[13px] leading-[18px] text-on-brand/90">
                    {fromSticker
                      ? 'Check what we read from your sticker, then tell us what the appliance is doing.'
                      : 'Tell us about the appliance and what it is doing. Any household appliance works.'}
                  </Text>
                </View>
              </View>
            </View>

            <View
              className={`mt-[-28px] gap-[20px] rounded-t-[28px] bg-auth-background p-[24px] ${
                submitting ? 'opacity-55' : ''
              }`}
            >
              {scanNote ? (
                <View className="rounded-[14px] bg-auth-brand-soft px-[12px] py-[10px]">
                  <Text className="font-manrope-semibold text-[12.5px] leading-[18px] text-auth-brand-pressed">
                    {scanNote}
                  </Text>
                </View>
              ) : null}

              <GroupHeading number={1} title="Your appliance" />

              <IntakeField
                label="Brand"
                error={errors.brand}
                reading={brandReading}
                hint={
                  brandReading === 'read'
                    ? 'Read from your sticker. Please check it.'
                    : brandReading === 'check'
                      ? 'We weren’t sure about this. Please check it against your sticker.'
                      : null
                }
                placeholder="e.g. Samsung, Philips, Dyson"
                value={brand}
                onChangeText={(value) => {
                  setBrand(value);
                  clearError('brand');
                }}
                maxLength={DIAGNOSIS_LIMITS.brand}
                autoCapitalize="words"
                autoCorrect={false}
                textContentType="organizationName"
                returnKeyType="next"
                editable={!submitting}
                onSubmitEditing={() => modelRef.current?.focus()}
              />

              <IntakeField
                ref={modelRef}
                label="Model number"
                optional
                mono
                error={errors.modelNumber}
                reading={modelReading}
                hint={
                  modelReading === 'read'
                    ? 'Read from your sticker. Please check every character.'
                    : modelReading === 'check'
                      ? 'We weren’t sure about every character. Please check every character against your sticker.'
                      : modelReading === 'edited'
                        ? null
                        : 'Find it on the sticker inside the door or on the back'
                }
                placeholder="e.g. WW80T3040WW"
                value={modelNumber}
                onChangeText={(value) => {
                  setModelNumber(value);
                  clearError('modelNumber');
                }}
                onClear={() => {
                  setModelNumber('');
                  clearError('modelNumber');
                }}
                maxLength={DIAGNOSIS_LIMITS.modelNumber}
                autoCapitalize="characters"
                autoCorrect={false}
                returnKeyType="next"
                editable={!submitting}
                onSubmitEditing={() => errorCodeRef.current?.focus()}
              />

              <IntakeField
                ref={errorCodeRef}
                label="Error code"
                optional
                error={errors.errorCode}
                cue={errorCodeCue}
                hint={errorCodeCue ? 'Add the code from the display, e.g. 4C or E21.' : 'Only if the display shows one.'}
                placeholder="e.g. E21"
                value={errorCode}
                onChangeText={(value) => {
                  setErrorCode(value);
                  clearError('errorCode');
                }}
                maxLength={DIAGNOSIS_LIMITS.errorCode}
                autoCapitalize="characters"
                autoCorrect={false}
                returnKeyType="next"
                editable={!submitting}
                onSubmitEditing={() => symptomRef.current?.focus()}
              />

              <View className="mt-[8px]">
                <GroupHeading number={2} title="What’s happening" />
              </View>

              <CommonIssues
                description={symptom}
                disabled={submitting}
                onChange={(value) => {
                  setSymptom(value);
                  clearError('symptom');
                }}
              />

              <IntakeField
                ref={symptomRef}
                onFocus={onFieldFocus}
                onBlur={onFieldBlur}
                label="Describe the problem"
                error={errors.symptom}
                placeholder="e.g. The air fryer turns on but stops heating after about five minutes."
                value={symptom}
                onChangeText={(value) => {
                  setSymptom(value);
                  clearError('symptom');
                }}
                maxLength={DIAGNOSIS_LIMITS.symptom}
                multiline
                numberOfLines={4}
                textAlignVertical="top"
                autoCapitalize="sentences"
                editable={!submitting}
              />
            </View>
          </ScrollView>

          {/* Transparent footer overlapping the scroll's bottom so the button floats. */}
          <View
            pointerEvents="box-none"
            className="px-[24px] pb-[16px] pt-[8px]"
            style={{ marginTop: -footerHeight }}
            onLayout={(event) => setFooterHeight(Math.round(event.nativeEvent.layout.height))}
          >
            {formError ? (
              <View className="mb-[12px]">
                <BlueAuthBanner message={formError} />
              </View>
            ) : null}
            <BlueSubmitButton
              label="Start diagnosis"
              loadingLabel="Starting…"
              arrow
              loading={submitting}
              onPress={() => void handleSubmit()}
            />
          </View>
        </KeyboardAvoider>
      </View>
      <StatusBarFade />
    </SafeAreaView>
  );
}

/**
 * iOS: the stock `KeyboardAvoidingView`. Android: a plain view padded by the
 * measured keyboard overlap, because edge-to-edge never shrinks the window and
 * `KeyboardAvoidingView` did not lift the form there.
 */
export function KeyboardAvoider({
  ios,
  offset,
  overlap,
  children,
}: {
  ios: boolean;
  offset: number;
  overlap: number;
  children: ReactNode;
}) {
  if (ios) {
    return (
      <KeyboardAvoidingView className="flex-1" behavior="padding" keyboardVerticalOffset={offset}>
        {children}
      </KeyboardAvoidingView>
    );
  }
  return (
    <View className="flex-1" style={{ paddingBottom: overlap }}>
      {children}
    </View>
  );
}

/** Numbered heading of one of the sheet's two groups. */
function GroupHeading({ number, title }: { number: number; title: string }) {
  return (
    <View className="mb-[-4px] flex-row items-center gap-[10px]">
      <View className="h-[24px] w-[24px] items-center justify-center rounded-[8px] bg-auth-brand-soft">
        <Text className="font-manrope-bold text-[12px] leading-[16px] text-auth-brand-pressed">{number}</Text>
      </View>
      <Text accessibilityRole="header" className="font-manrope-bold text-[15px] leading-[20px] text-auth-text">
        {title}
      </Text>
      <View className="h-[1px] flex-1 bg-auth-border" />
    </View>
  );
}
