import { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  BackHandler,
  Keyboard,
  KeyboardAvoidingView,
  Pressable,
  ScrollView,
  Text,
  View,
  type TextInputInstance,
} from 'react-native';
import { Stack, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AuthIcon } from '@/components/auth/AuthIcon';
import { FocusedStatusBar } from '@/components/auth/FocusedStatusBar';
import { PasswordStrengthMeter } from '@/components/auth/PasswordStrengthMeter';
import { Entrance } from '@/components/home/motion';
import { ChangePasswordHeader } from '@/components/profile/ChangePasswordHeader';
import { PasswordInput } from '@/components/profile/PasswordInput';
import { PasswordUpdatedView } from '@/components/profile/PasswordUpdatedView';
import { authColors, authShadows, homeBlueShadows, profileBlueMotion } from '@/constants/theme';
import { useAuth } from '@/context/AuthContext';
import { useChangePasswordForm } from '@/hooks/useChangePasswordForm';
import { passwordDensity } from '@/lib/password-layout';

export default function ChangePasswordScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const newPasswordRef = useRef<TextInputInstance>(null);
  const { currentPassword, newPassword, errors, submitting, done, changeCurrent, changeNew, submit } =
    useChangePasswordForm();
  const [height, setHeight] = useState(0);
  const [keyboardOpen, setKeyboardOpen] = useState(false);

  useEffect(() => {
    const shown = Keyboard.addListener('keyboardDidShow', () => setKeyboardOpen(true));
    const hidden = Keyboard.addListener('keyboardDidHide', () => setKeyboardOpen(false));
    return () => {
      shown.remove();
      hidden.remove();
    };
  }, []);

  // Sign-out is already under way during the hand-off, so Back does nothing.
  useEffect(() => {
    if (!done) return undefined;
    const back = BackHandler.addEventListener('hardwareBackPress', () => true);
    return () => back.remove();
  }, [done]);

  const bottomSpace = keyboardOpen ? 12 : Math.max(insets.bottom, 16);
  const density = passwordDensity({
    height,
    insetTop: insets.top,
    insetBottom: bottomSpace,
    currentError: Boolean(errors.current),
    nextError: Boolean(errors.next),
    formError: Boolean(errors.form),
  });
  const tight = density === 'tight';
  const tooShort = newPassword.length > 0 && newPassword.length < 8;

  return (
    <>
      <Stack.Screen options={{ gestureEnabled: !done }} />
      {done ? (
        <PasswordUpdatedView />
      ) : (
        <View className="flex-1 bg-auth-background">
          <FocusedStatusBar />
          <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
            <View className="flex-1" onLayout={({ nativeEvent }) => setHeight(nativeEvent.layout.height)}>
              {/* The layout shrinks to fit, so this only scrolls when text is enlarged or the screen is very small. */}
              <ScrollView
                contentContainerClassName="grow"
                keyboardShouldPersistTaps="handled"
                bounces={false}
                overScrollMode="never"
                showsVerticalScrollIndicator={false}
              >
                <ChangePasswordHeader
                  username={user?.username}
                  density={density}
                  onBack={() => (router.canGoBack() ? router.back() : router.replace('/profile'))}
                />
                <View
                  className={`-mt-[36px] w-full max-w-[480px] flex-1 self-center rounded-t-[28px] bg-auth-background px-[24px] ${
                    tight ? 'pt-[12px]' : 'pt-[22px]'
                  }`}
                >
                  <Entrance spec={profileBlueMotion.entrance.activity}>
                    <View
                      className={`rounded-[22px] bg-auth-surface px-[16px] pt-[4px] ${tight ? 'pb-[12px]' : 'pb-[18px]'}`}
                      style={homeBlueShadows.card}
                    >
                      <PasswordInput
                        label="Current password"
                        icon="lock"
                        tight={tight}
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
                        icon="key"
                        tight={tight}
                        count={tooShort ? `${newPassword.length} / 8` : null}
                        placeholder="Enter new password"
                        value={newPassword}
                        onChangeText={changeNew}
                        error={errors.next}
                        editable={!submitting}
                        autoComplete="new-password"
                        textContentType="newPassword"
                        returnKeyType="done"
                        onSubmitEditing={() => void submit()}
                      />
                      {errors.next ? null : (
                        <PasswordStrengthMeter
                          password={newPassword}
                          currentPassword={currentPassword}
                          hideRules={tight}
                        />
                      )}
                    </View>
                  </Entrance>

                  {errors.form ? (
                    <View
                      accessibilityLiveRegion="polite"
                      className="mt-[16px] flex-row gap-[8px] rounded-[14px] bg-auth-error-soft px-[14px] py-[12px]"
                    >
                      <AuthIcon name="alert" color={authColors.error} />
                      <Text className="flex-1 font-manrope-semibold text-[12.5px] leading-[18px] text-auth-error">
                        {errors.form}
                      </Text>
                    </View>
                  ) : null}

                  <View className="flex-1" />

                  <View className={tight ? 'pt-[10px]' : 'pt-[16px]'} style={{ paddingBottom: bottomSpace }}>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="Update password"
                      accessibilityState={{ disabled: submitting, busy: submitting }}
                      disabled={submitting}
                      onPress={() => void submit()}
                      className={`flex-row items-center justify-center gap-[8px] rounded-[16px] bg-auth-brand active:bg-auth-brand-pressed ${
                        tight ? 'h-[50px]' : 'h-[56px]'
                      } ${submitting ? 'opacity-85' : ''}`}
                      style={authShadows.cta}
                    >
                      {submitting ? <ActivityIndicator size="small" color={authColors.onBrand} /> : null}
                      <Text className="font-manrope-bold text-[16px] text-on-brand">
                        {submitting ? 'Updating…' : 'Update password'}
                      </Text>
                    </Pressable>
                    {tight ? null : (
                      <View className="mt-[10px] flex-row items-center justify-center gap-[6px]">
                        <AuthIcon name="info" color={authColors.textMuted} size={16} strokeWidth={2.2} />
                        <Text className="font-manrope-semibold text-[11.5px] leading-[15px] text-auth-text-muted">
                          You’ll be signed out on this device
                        </Text>
                      </View>
                    )}
                  </View>
                </View>
              </ScrollView>
            </View>
          </KeyboardAvoidingView>
        </View>
      )}
    </>
  );
}
