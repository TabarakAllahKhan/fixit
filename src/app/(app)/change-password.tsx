import { useRef } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Pressable,
  ScrollView,
  Text,
  View,
  type TextInputInstance,
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FormMessage } from '@/components/auth/FormMessage';
import { PressableScale } from '@/components/home/motion';
import { PasswordInput } from '@/components/profile/PasswordInput';
import { colors } from '@/constants/theme';
import { useChangePasswordForm } from '@/hooks/useChangePasswordForm';

export default function ChangePasswordScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const newPasswordRef = useRef<TextInputInstance>(null);
  const { currentPassword, newPassword, errors, submitting, changeCurrent, changeNew, submit } =
    useChangePasswordForm();

  return (
    <View className="flex-1 bg-background" style={{ paddingTop: insets.top }}>
      <View className="h-14 flex-row items-center gap-2 px-4">
        <PressableScale
          accessibilityRole="button"
          accessibilityLabel="Go back"
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/profile'))}
          className="h-11 w-11 items-center justify-center rounded-pill border border-border bg-surface"
        >
          <Ionicons name="arrow-back" size={20} color={colors.textPrimary} />
        </PressableScale>
        <Text accessibilityRole="header" numberOfLines={1} className="min-w-0 flex-1 font-manrope-bold text-username text-primary">
          Change password
        </Text>
      </View>

      <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
        <ScrollView contentContainerClassName="grow" keyboardShouldPersistTaps="handled">
          <View
            className="w-full max-w-[480px] flex-1 gap-4 self-center px-6 pt-4"
            style={{ paddingBottom: Math.max(insets.bottom, 16) + 8 }}
          >
            <View className="flex-row gap-2 rounded-card bg-brand-soft p-4">
              <Ionicons name="information-circle-outline" size={20} color={colors.brand} />
              <Text className="flex-1 font-manrope-medium text-body-sm text-primary">
                Updating your password signs you out on this device. Other active sessions may take up to 15 minutes to
                expire.
              </Text>
            </View>

            <PasswordInput
              label="Current password"
              placeholder="Enter current password"
              value={currentPassword}
              onChangeText={changeCurrent}
              error={errors.current}
              editable={!submitting}
              autoComplete="current-password"
              textContentType="password"
              returnKeyType="next"
              submitBehavior="submit"
              onSubmitEditing={() => newPasswordRef.current?.focus()}
            />
            <PasswordInput
              ref={newPasswordRef}
              label="New password"
              placeholder="Enter new password"
              hint="8–72 characters, different from your current one"
              value={newPassword}
              onChangeText={changeNew}
              error={errors.next}
              editable={!submitting}
              autoComplete="new-password"
              textContentType="newPassword"
              returnKeyType="done"
              onSubmitEditing={() => void submit()}
            />

            {errors.form ? <FormMessage message={errors.form} /> : null}

            <View className="flex-1" />

            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Update password"
              accessibilityState={{ disabled: submitting, busy: submitting }}
              disabled={submitting}
              onPress={() => void submit()}
              className="h-[52px] flex-row items-center justify-center gap-2 rounded-card bg-brand active:bg-brand-pressed"
            >
              {submitting ? <ActivityIndicator size="small" color={colors.white} /> : null}
              <Text className="font-manrope-bold text-body-lg text-on-brand">
                {submitting ? 'Updating…' : 'Update password'}
              </Text>
            </Pressable>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}
