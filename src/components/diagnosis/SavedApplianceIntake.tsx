import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Keyboard, Platform, ScrollView, Text, View, type TextInputInstance } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Stack, useRouter, type Href } from 'expo-router';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { ApplianceUnavailable } from '@/components/appliances/ApplianceUnavailable';
import { StatusBarFade } from '@/components/appliances/DetailsHeader';
import { AuthBackdrop } from '@/components/auth/AuthBackdrop';
import { AuthIcon } from '@/components/auth/AuthIcon';
import { BlueAuthBanner } from '@/components/auth/BlueAuthField';
import { BlueSubmitButton } from '@/components/auth/BlueSubmitButton';
import { FocusedStatusBar } from '@/components/auth/FocusedStatusBar';
import { CommonIssues } from '@/components/diagnosis/CommonIssues';
import { KeyboardAvoider } from '@/components/diagnosis/DiagnosisIntakeForm';
import { IntakeField } from '@/components/diagnosis/IntakeField';
import { PressableScale } from '@/components/home/motion';
import { LottieIcon } from '@/components/profile/LottieIcon';
import { authColors } from '@/constants/theme';
import { useAuth } from '@/context/AuthContext';
import { isApplianceGone } from '@/hooks/useApplianceDetails';
import { useKeyboardScroll } from '@/hooks/useKeyboardScroll';
import { getApiErrorMessage } from '@/lib/api-error';
import { getAppliance } from '@/lib/appliance-api';
import { createDiagnosisSession } from '@/lib/diagnosis-api';
import { getSelectedStarter } from '@/lib/symptom-starters';
import {
  DIAGNOSIS_LIMITS,
  hasDiagnosisErrors,
  validateCreateDiagnosisForAppliance,
  type DiagnosisFieldErrors,
} from '@/lib/diagnosis-validation';
import type { Appliance } from '@/types/home';

const FALLBACK_ERROR = 'We could not start the diagnosis. Please try again.';

interface Props {
  applianceId: string;
  /** Optional editable symptom starter (Home chips). */
  initialSymptom?: string | null;
}

type Load = { status: 'loading' } | { status: 'unavailable' } | { status: 'error'; message: string } | { status: 'ready'; appliance: Appliance };

/**
 * Diagnosis intake for a saved appliance (`diagnose/new?applianceId=…`). Brand
 * and model are shown read-only from the saved row and never sent: the request
 * carries only `applianceId`, the optional error code and the symptom, so no
 * duplicate appliance can be created. There is no sticker scan in this mode.
 * A missing or foreign appliance (404) never falls back to creating a new one.
 */
export function SavedApplianceIntake({ applianceId, initialSymptom }: Props) {
  const { accessToken } = useAuth();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const submittingRef = useRef(false);
  const symptomRef = useRef<TextInputInstance>(null);
  const { containerRef, scrollRef, offset, measureOffset, keyboardOverlap, scrollToField, onFieldFocus, onFieldBlur } =
    useKeyboardScroll();
  const [footerHeight, setFooterHeight] = useState(0);

  const [load, setLoad] = useState<Load>({ status: 'loading' });
  const [errorCode, setErrorCode] = useState('');
  const [symptom, setSymptom] = useState(initialSymptom ?? '');
  const [errors, setErrors] = useState<DiagnosisFieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const loadAppliance = useCallback(async () => {
    setLoad({ status: 'loading' });
    try {
      setLoad({ status: 'ready', appliance: await getAppliance(accessToken, applianceId) });
    } catch (error) {
      setLoad(
        isApplianceGone(error)
          ? { status: 'unavailable' }
          : { status: 'error', message: getApiErrorMessage(error, 'We could not load this appliance.') },
      );
    }
  }, [accessToken, applianceId]);

  // Load once per appliance; a token refresh must not reset what the user typed.
  const loadedFor = useRef<string | null>(null);
  useEffect(() => {
    if (loadedFor.current === applianceId) return;
    loadedFor.current = applianceId;
    void loadAppliance();
  }, [applianceId, loadAppliance]);

  function clearError(field: keyof DiagnosisFieldErrors): void {
    setErrors((current) => (current[field] ? { ...current, [field]: undefined } : current));
    if (formError) setFormError(null);
  }

  async function handleSubmit(): Promise<void> {
    // The ref blocks a second submit before React re-renders the disabled button.
    if (submittingRef.current) return;

    setFormError(null);
    const nextErrors = validateCreateDiagnosisForAppliance({ errorCode, symptom });
    setErrors(nextErrors);
    if (hasDiagnosisErrors(nextErrors)) return;

    submittingRef.current = true;
    setSubmitting(true);
    let navigated = false;
    try {
      const session = await createDiagnosisSession(accessToken, { applianceId, errorCode, symptom });
      Keyboard.dismiss();
      navigated = true;
      // Replace so Back from the chat returns to the appliance, not to this form.
      router.replace(`/diagnose/${encodeURIComponent(session.id)}` as Href);
    } catch (error) {
      if (isApplianceGone(error)) {
        setLoad({ status: 'unavailable' });
      } else {
        setFormError(getApiErrorMessage(error, FALLBACK_ERROR));
      }
    } finally {
      if (!navigated) {
        submittingRef.current = false;
        setSubmitting(false);
      }
    }
  }

  const detailsHref = `/appliances/${encodeURIComponent(applianceId)}` as Href;
  const goBack = () => (router.canGoBack() ? router.back() : router.replace(detailsHref));
  const header = (
    <View className="overflow-hidden px-[24px] pb-[52px]" style={{ paddingTop: insets.top + 9 }}>
      <Stack.Screen options={{ headerShown: false }} />
      <AuthBackdrop glowAt={0.3} glowX={0.8} glowRadius={[300, 200]} glowOpacity={0.5} midStop={0.45} fadeAt={1} />
      <View className="flex-row items-center gap-[12px] pt-[8px]">
        <PressableScale
          accessibilityRole="button"
          accessibilityLabel="Go back"
          onPress={goBack}
          className="h-[44px] w-[44px] items-center justify-center rounded-[14px] border border-notify-glass-border bg-notify-glass"
        >
          <AuthIcon name="back" color={authColors.onBrand} size={24} />
        </PressableScale>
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
            Tell us what your appliance is doing. We already know which one it is.
          </Text>
        </View>
      </View>
    </View>
  );

  // Loading, unavailable and error states share the blue header with a sheet below it.
  if (load.status !== 'ready') {
    return (
      <View className="flex-1 bg-auth-background">
        <FocusedStatusBar />
        {header}
        <View className="mt-[-28px] flex-1 rounded-t-[28px] bg-auth-background">
          {load.status === 'loading' ? (
            <View className="flex-1 items-center justify-center">
              <ActivityIndicator color={authColors.brand} accessibilityLabel="Loading appliance" />
            </View>
          ) : load.status === 'unavailable' ? (
            <ApplianceUnavailable
              body="No diagnosis was started and nothing new was saved."
              onBack={() => router.replace('/appliances')}
            />
          ) : (
            <View className="gap-[20px] p-[24px]">
              <BlueAuthBanner message={load.message} />
              <BlueSubmitButton label="Try again" loadingLabel="Loading…" onPress={() => void loadAppliance()} />
            </View>
          )}
        </View>
        <StatusBarFade />
      </View>
    );
  }

  const { appliance } = load;
  const name = [appliance.brand, appliance.modelNumber].filter(Boolean).join(' ');

  return (
    <SafeAreaView className="flex-1 bg-auth-background" edges={['bottom', 'left', 'right']}>
      <FocusedStatusBar />
      <View ref={containerRef} className="flex-1" onLayout={measureOffset} collapsable={false}>
        <KeyboardAvoider ios={Platform.OS === 'ios'} offset={offset} overlap={keyboardOverlap}>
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
            {header}
            <View
              className={`mt-[-28px] gap-[20px] rounded-t-[28px] bg-auth-background p-[24px] ${
                submitting ? 'opacity-55' : ''
              }`}
            >
              <View
                accessible
                accessibilityLabel={`Diagnosing ${name}. Brand and model come from your saved appliance and cannot be edited here.`}
                className="flex-row items-center gap-[12px] rounded-[18px] border-[1.5px] border-auth-border bg-auth-surface px-[14px] py-[12px]"
              >
                <View className="h-[52px] w-[52px] items-center justify-center rounded-[14px] bg-auth-brand-soft">
                  <Ionicons name="cube-outline" size={26} color={authColors.brand} />
                </View>
                <View className="min-w-0 flex-1">
                  <Text className="font-manrope-bold text-[10.5px] leading-[14px] tracking-[1px] text-auth-brand">
                    DIAGNOSING
                  </Text>
                  <Text numberOfLines={1} className="mt-[2px] font-manrope-bold text-[17px] leading-[22px] text-auth-text">
                    {appliance.brand}
                  </Text>
                  {appliance.modelNumber ? (
                    <Text numberOfLines={1} className="font-manrope-semibold text-[12.5px] leading-[17px] text-auth-text-muted">
                      {appliance.modelNumber}
                    </Text>
                  ) : null}
                </View>
                <View className="h-[36px] w-[36px] items-center justify-center rounded-[12px] bg-auth-background">
                  <Ionicons name="lock-closed-outline" size={18} color={authColors.textMuted} />
                </View>
              </View>

              <IntakeField
                label="Error code"
                optional
                error={errors.errorCode}
                cue={getSelectedStarter(symptom) === 'error-code' && !errorCode.trim()}
                hint={
                  getSelectedStarter(symptom) === 'error-code' && !errorCode.trim()
                    ? 'Add the code from the display, e.g. 4C or E21.'
                    : 'Only if the display shows one.'
                }
                placeholder="e.g. E4 or HE1"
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
                label="What is the problem?"
                error={errors.symptom}
                placeholder="Describe what the appliance is doing or not doing."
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

              <Text className="font-manrope-semibold text-[12px] leading-[17px] text-auth-text-muted">
                Brand and model come from your saved appliance, so there is no sticker scan here.
              </Text>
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
              disabled={!symptom.trim()}
              onPress={() => void handleSubmit()}
            />
          </View>
        </KeyboardAvoider>
      </View>
      <StatusBarFade />
    </SafeAreaView>
  );
}
