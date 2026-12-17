import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Keyboard, KeyboardAvoidingView, Platform, ScrollView, Text, View, type TextInputInstance } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Stack, useRouter, type Href } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ApplianceUnavailable } from '@/components/appliances/ApplianceUnavailable';
import { ScreenHeader } from '@/components/appliances/ScreenHeader';
import { AuthPrimaryButton } from '@/components/auth/AuthPrimaryButton';
import { AuthTextField } from '@/components/auth/AuthTextField';
import { FormMessage } from '@/components/auth/FormMessage';
import { CommonIssues } from '@/components/diagnosis/CommonIssues';
import { colors } from '@/constants/theme';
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
  const { containerRef, scrollRef, offset, measureOffset, keyboardVisible, scrollToField, onFieldFocus, onFieldBlur } =
    useKeyboardScroll();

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
  const header = (
    <>
      <Stack.Screen options={{ headerShown: false }} />
      <ScreenHeader title="New diagnosis" fallbackHref={detailsHref} />
    </>
  );

  if (load.status === 'loading') {
    return (
      <View className="flex-1 bg-background">
        {header}
        <View className="flex-1 items-center justify-center">
          <ActivityIndicator color={colors.brand} accessibilityLabel="Loading appliance" />
        </View>
      </View>
    );
  }

  if (load.status === 'unavailable') {
    return (
      <View className="flex-1 bg-background">
        {header}
        <ApplianceUnavailable
          body="No diagnosis was started and nothing new was saved."
          onBack={() => router.replace('/appliances')}
        />
      </View>
    );
  }

  if (load.status === 'error') {
    return (
      <View className="flex-1 bg-background">
        {header}
        <View className="flex-1 justify-center gap-5 px-6 pb-24">
          <FormMessage message={load.message} />
          <AuthPrimaryButton label="Try again" onPress={() => void loadAppliance()} />
        </View>
      </View>
    );
  }

  const { appliance } = load;
  const name = [appliance.brand, appliance.modelNumber].filter(Boolean).join(' ');

  return (
    <View className="flex-1 bg-background">
      {header}
      <View ref={containerRef} className="flex-1" onLayout={measureOffset} collapsable={false}>
        <KeyboardAvoidingView
          className="flex-1"
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          keyboardVerticalOffset={offset}
        >
          <ScrollView
            ref={scrollRef}
            className="flex-1"
            contentContainerClassName={`gap-5 px-6 pt-2 ${keyboardVisible ? 'pb-12' : 'pb-6'}`}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'none'}
            onLayout={scrollToField}
            onContentSizeChange={scrollToField}
            showsVerticalScrollIndicator={false}
          >
            <View
              accessible
              accessibilityLabel={`Diagnosing ${name}. Brand and model come from your saved appliance and cannot be edited here.`}
              className="flex-row items-center gap-3 rounded-card border border-border bg-brand-soft py-3.5 pl-4 pr-4"
            >
              <View className="h-11 w-11 items-center justify-center rounded-badge bg-surface">
                <Ionicons name="cube-outline" size={22} color={colors.brand} />
              </View>
              <View className="min-w-0 flex-1 gap-0.5">
                <Text className="font-manrope-bold text-eyebrow text-brand">DIAGNOSING</Text>
                <Text numberOfLines={1} className="font-manrope-bold text-section-title text-primary">
                  {appliance.brand}
                </Text>
                {appliance.modelNumber ? (
                  <Text numberOfLines={1} className="font-manrope-medium text-body-sm text-secondary">
                    {appliance.modelNumber}
                  </Text>
                ) : null}
              </View>
              <Ionicons name="lock-closed-outline" size={18} color={colors.textSecondary} />
            </View>

            <AuthTextField
              label="Error code (optional)"
              error={errors.errorCode}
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

            <AuthTextField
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

            <Text className="font-manrope-medium text-caption text-secondary">
              Brand and model come from your saved appliance, so there is no sticker scan here.
            </Text>

            {formError ? <FormMessage message={formError} /> : null}
          </ScrollView>

          <View style={{ paddingBottom: Math.max(insets.bottom, 16) }} className="bg-background px-6 pt-3">
            <AuthPrimaryButton
              label="Start diagnosis"
              loadingLabel="Starting…"
              loading={submitting}
              disabled={!symptom.trim()}
              onPress={() => void handleSubmit()}
            />
          </View>
        </KeyboardAvoidingView>
      </View>
    </View>
  );
}
