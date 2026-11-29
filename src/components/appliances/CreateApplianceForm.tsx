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
import { colors, fontFamily, spacing } from '@/constants/theme';
import { useAuth } from '@/context/AuthContext';
import { getApiErrorMessage } from '@/lib/api-error';
import { createAppliance } from '@/lib/appliance-api';
import {
  hasApplianceErrors,
  normalizeCreateAppliance,
  validateCreateAppliance,
  type ApplianceFieldErrors,
} from '@/lib/appliance-validation';
import type { CreateApplianceInput } from '@/types/appliance';

const EMPTY_ERRORS: ApplianceFieldErrors = {};
const FALLBACK_ERROR = 'We could not save this appliance. Please try again.';

/** Create form with client validation, authenticated save and list refresh. */
export function CreateApplianceForm() {
  const { accessToken } = useAuth();
  const router = useRouter();
  const submittingRef = useRef(false);
  const brandRef = useRef<TextInputInstance>(null);
  const modelRef = useRef<TextInputInstance>(null);
  const nicknameRef = useRef<TextInputInstance>(null);

  const [brand, setBrand] = useState('');
  const [modelNumber, setModelNumber] = useState('');
  const [nickname, setNickname] = useState('');
  const [errors, setErrors] = useState<ApplianceFieldErrors>(EMPTY_ERRORS);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  function clearError(field: keyof ApplianceFieldErrors): void {
    setErrors((current) => (current[field] ? { ...current, [field]: undefined } : current));
    if (formError) setFormError(null);
  }

  async function handleSubmit(): Promise<void> {
    if (submittingRef.current) return;

    setFormError(null);
    const input: CreateApplianceInput = { brand, modelNumber, nickname };
    const nextErrors = validateCreateAppliance(input);
    setErrors(nextErrors);
    if (hasApplianceErrors(nextErrors)) return;

    submittingRef.current = true;
    setSubmitting(true);

    try {
      const normalized = normalizeCreateAppliance(input);
      const created = await createAppliance(accessToken, normalized);
      Keyboard.dismiss();
      // The list uses this id to trigger an explicit refresh after creation.
      router.navigate(`/appliances?created=${encodeURIComponent(created.id)}` as Href);
    } catch (error) {
      setFormError(getApiErrorMessage(error, FALLBACK_ERROR));
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  }

  return (
    <SafeAreaView style={styles.safe} edges={['bottom', 'left', 'right']}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'android' ? 'padding' : undefined}
      >
        <ScrollView
          style={styles.flex}
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
          showsVerticalScrollIndicator={false}
        >
          <Text style={styles.eyebrow}>APPLIANCE DETAILS</Text>
          <Text style={styles.title}>Add an appliance</Text>
          <Text style={styles.description}>
            Save a few details now so diagnoses start with the right machine.
          </Text>

          <View style={styles.fields}>
            <AuthTextField
              ref={brandRef}
              label="Brand"
              error={errors.brand}
              placeholder="e.g. Whirlpool"
              value={brand}
              onChangeText={(value) => {
                setBrand(value);
                clearError('brand');
              }}
              maxLength={120}
              autoCapitalize="words"
              autoCorrect={false}
              textContentType="organizationName"
              returnKeyType="next"
              editable={!submitting}
              onSubmitEditing={() => modelRef.current?.focus()}
            />

            <AuthTextField
              ref={modelRef}
              label="Model number"
              error={errors.modelNumber}
              hint="Optional, but helps find model-specific guidance"
              placeholder="e.g. WED8300SW0"
              value={modelNumber}
              onChangeText={(value) => {
                setModelNumber(value);
                clearError('modelNumber');
              }}
              maxLength={80}
              autoCapitalize="characters"
              autoCorrect={false}
              returnKeyType="next"
              editable={!submitting}
              onSubmitEditing={() => nicknameRef.current?.focus()}
            />

            <AuthTextField
              ref={nicknameRef}
              label="Nickname"
              error={errors.nickname}
              hint="Optional"
              placeholder="e.g. Laundry room washer"
              value={nickname}
              onChangeText={(value) => {
                setNickname(value);
                clearError('nickname');
              }}
              maxLength={100}
              autoCapitalize="sentences"
              returnKeyType="done"
              editable={!submitting}
              onSubmitEditing={() => void handleSubmit()}
            />
          </View>

          {errors.form ? <FormMessage message={errors.form} /> : null}
          {formError ? <FormMessage message={formError} /> : null}

          <AuthPrimaryButton
            label="Save appliance"
            loadingLabel="Saving…"
            loading={submitting}
            onPress={() => void handleSubmit()}
          />
        </ScrollView>
      </KeyboardAvoidingView>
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
  fields: { marginTop: spacing.xl, gap: spacing.lg },
});
