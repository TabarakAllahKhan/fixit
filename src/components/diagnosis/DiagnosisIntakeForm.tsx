import { useRef, useState } from 'react';
import {
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type TextInputInstance,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter, type Href } from 'expo-router';
import { AuthPrimaryButton } from '@/components/auth/AuthPrimaryButton';
import { AuthTextField } from '@/components/auth/AuthTextField';
import { FormMessage } from '@/components/auth/FormMessage';
import { ReadingSuggestions } from '@/components/diagnosis/ReadingSuggestions';
import { colors, fontFamily, spacing } from '@/constants/theme';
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
  const submittingRef = useRef(false);
  const modelRef = useRef<TextInputInstance>(null);
  const errorCodeRef = useRef<TextInputInstance>(null);
  const symptomRef = useRef<TextInputInstance>(null);
  const { containerRef, scrollRef, offset, measureOffset, keyboardVisible, scrollToField, onFieldFocus, onFieldBlur } =
    useKeyboardScroll();

  const [brand, setBrand] = useState(initialValues?.brand ?? '');
  const [modelNumber, setModelNumber] = useState(initialValues?.modelNumber ?? '');
  const fromSticker = initialValues?.fromSticker === true;
  const brandSuggestions = initialValues?.brandSuggestions ?? [];
  const modelSuggestions = initialValues?.modelNumberSuggestions ?? [];
  // A detected value is prefilled but still needs the user's check; the hint
  // stays only while the field still holds the value read from the sticker.
  const brandFromSticker = fromSticker && Boolean(initialValues?.brand) && brand === initialValues?.brand;
  const modelFromSticker =
    fromSticker && Boolean(initialValues?.modelNumber) && modelNumber === initialValues?.modelNumber;
  const [errorCode, setErrorCode] = useState('');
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

  return (
    <SafeAreaView style={styles.safe} edges={['bottom', 'left', 'right']}>
      <View ref={containerRef} style={styles.flex} onLayout={measureOffset} collapsable={false}>
        <KeyboardAvoidingView
          style={styles.flex}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          keyboardVerticalOffset={offset}
        >
          <ScrollView
            ref={scrollRef}
            style={styles.flex}
            contentContainerStyle={[styles.content, keyboardVisible && styles.contentKeyboard]}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'none'}
            onLayout={scrollToField}
            onContentSizeChange={scrollToField}
            showsVerticalScrollIndicator={false}
          >
            <Text style={styles.eyebrow}>NEW DIAGNOSIS</Text>
            <Text style={styles.title}>What needs fixing?</Text>
            <Text style={styles.description}>
              {fromSticker
                ? 'Check what we read from your sticker, then tell us what the appliance is doing.'
                : 'Tell us about the appliance and what it is doing. Any household appliance works.'}
            </Text>
            {fromSticker && initialValues?.scanNote ? (
              <Text style={styles.scanNote}>{initialValues.scanNote}</Text>
            ) : null}

            <View style={styles.fields}>
              <View style={styles.fieldGroup}>
                <AuthTextField
                  label="Brand"
                  error={errors.brand}
                  hint={brandFromSticker ? 'Read from your sticker. Please check it.' : null}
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
                <ReadingSuggestions
                  fieldLabel="brand"
                  suggestions={brandSuggestions}
                  value={brand}
                  disabled={submitting}
                  onSelect={(value) => {
                    setBrand(value);
                    clearError('brand');
                  }}
                />
              </View>

              <View style={styles.fieldGroup}>
                <AuthTextField
                  ref={modelRef}
                  label="Model number (optional)"
                  error={errors.modelNumber}
                  hint={
                    modelFromSticker
                      ? 'Read from your sticker. Please check every character.'
                      : 'Find it on the sticker inside the door or on the back'
                  }
                  placeholder="e.g. WW80T3040WW"
                  value={modelNumber}
                  onChangeText={(value) => {
                    setModelNumber(value);
                    clearError('modelNumber');
                  }}
                  maxLength={DIAGNOSIS_LIMITS.modelNumber}
                  autoCapitalize="characters"
                  autoCorrect={false}
                  returnKeyType="next"
                  editable={!submitting}
                  onSubmitEditing={() => errorCodeRef.current?.focus()}
                />
                <ReadingSuggestions
                  fieldLabel="model number"
                  suggestions={modelSuggestions}
                  value={modelNumber}
                  disabled={submitting}
                  onSelect={(value) => {
                    setModelNumber(value);
                    clearError('modelNumber');
                  }}
                />
              </View>

              <AuthTextField
                ref={errorCodeRef}
                label="Error code (optional)"
                error={errors.errorCode}
                hint="Only if the display shows one."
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

              <AuthTextField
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

            {formError ? <FormMessage message={formError} /> : null}

            <View style={styles.submit}>
              <AuthPrimaryButton
                label="Start diagnosis"
                loadingLabel="Starting…"
                loading={submitting}
                onPress={() => void handleSubmit()}
              />
            </View>
          </ScrollView>
        </KeyboardAvoidingView>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.canvas },
  flex: { flex: 1 },
  content: {
    paddingHorizontal: spacing.screen,
    paddingTop: spacing.lg,
    paddingBottom: spacing.xxxl,
  },
  contentKeyboard: { paddingBottom: spacing.xxxl + spacing.xl },
  eyebrow: {
    fontFamily: fontFamily.bold,
    fontSize: 11,
    lineHeight: 15,
    letterSpacing: 1.2,
    color: colors.forest,
  },
  title: {
    marginTop: spacing.sm,
    fontFamily: fontFamily.bold,
    fontSize: 24,
    lineHeight: 30,
    color: colors.ink,
  },
  description: {
    marginTop: spacing.xs,
    fontFamily: fontFamily.regular,
    fontSize: 14,
    lineHeight: 20,
    color: colors.bannerSubtitle,
  },
  scanNote: {
    marginTop: spacing.md,
    fontFamily: fontFamily.medium,
    fontSize: 13,
    lineHeight: 18,
    color: colors.secondary,
  },
  fields: { marginTop: spacing.xl, gap: spacing.lg },
  fieldGroup: { gap: spacing.md },
  submit: { marginTop: spacing.xl },
});
