import { forwardRef, useState, type ReactNode } from 'react';
import { Pressable, Text, TextInput, View, type TextInputProps } from 'react-native';
import { AuthIcon, type AuthIconName } from '@/components/auth/AuthIcon';
import type { AuthTextInputRef } from '@/components/auth/AuthTextField';
import { authColors, authShadows } from '@/constants/theme';

interface Props extends Omit<TextInputProps, 'style'> {
  label: string;
  error?: string | null;
  icon: AuthIconName;
  /** Green check for a value that passes validation (visual hint only). */
  valid?: boolean;
  labelAccessory?: ReactNode;
  trailing?: ReactNode;
}

/** Field of the blue auth sheet (`.fld` / `.inp`): 54dp, 16 radius, focus and error states. */
export const BlueAuthField = forwardRef<AuthTextInputRef, Props>(function BlueAuthField(
  { label, error, icon, valid = false, labelAccessory, trailing, onFocus, onBlur, secureTextEntry, value, ...props },
  ref,
) {
  const [focused, setFocused] = useState(false);
  const hasError = Boolean(error);
  const dots = Boolean(secureTextEntry && value);

  const box = hasError
    ? 'border-auth-error bg-auth-error-soft/30'
    : focused
      ? 'border-auth-brand bg-auth-surface'
      : 'border-transparent bg-auth-background';

  return (
    <View>
      <View className="mb-[8px] flex-row items-center justify-between">
        <Text className="font-manrope-bold text-[13px] leading-[18px] text-auth-text">{label}</Text>
        {labelAccessory}
      </View>

      <View
        className={`min-h-[54px] flex-row items-center gap-[10px] rounded-field border-[1.5px] pl-[14px] pr-[6px] ${box}`}
        style={focused && !hasError ? authShadows.focusRing : undefined}
      >
        <AuthIcon name={icon} color={authColors.textMuted} />
        <TextInput
          ref={ref}
          {...props}
          value={value}
          secureTextEntry={secureTextEntry}
          placeholderTextColor={authColors.textMuted}
          selectionColor={authColors.brand}
          accessibilityLabel={props.accessibilityLabel ?? label}
          className={`h-[51px] min-w-0 flex-1 py-[0px] font-manrope-semibold text-auth-text outline-none ${
            dots ? 'text-[20px] tracking-[2.4px]' : 'text-[15px]'
          }`}
          onFocus={(event) => {
            setFocused(true);
            onFocus?.(event);
          }}
          onBlur={(event) => {
            setFocused(false);
            onBlur?.(event);
          }}
        />
        {valid && !hasError ? (
          <View className="mr-[8px] h-[26px] w-[26px] items-center justify-center rounded-full bg-auth-success-soft">
            <AuthIcon name="check" color={authColors.success} size={16} strokeWidth={2.2} />
          </View>
        ) : null}
        {trailing}
      </View>

      {error ? (
        <View className="mt-[6px] flex-row items-start gap-[6px]">
          <AuthIcon name="alert" color={authColors.error} size={16} />
          <Text className="flex-1 font-manrope-bold text-[12.5px] leading-[17px] text-auth-error">{error}</Text>
        </View>
      ) : null}
    </View>
  );
});

type PasswordProps = Omit<Props, 'secureTextEntry' | 'trailing' | 'icon' | 'valid'>;

/** Password variant with the 44dp show/hide eye. */
export const BlueAuthPasswordField = forwardRef<AuthTextInputRef, PasswordProps>(function BlueAuthPasswordField(
  props,
  ref,
) {
  const [visible, setVisible] = useState(false);

  return (
    <BlueAuthField
      ref={ref}
      {...props}
      icon="lock"
      secureTextEntry={!visible}
      autoCapitalize="none"
      autoCorrect={false}
      trailing={
        <Pressable
          onPress={() => setVisible((current) => !current)}
          accessibilityRole="button"
          accessibilityLabel={visible ? 'Hide password' : 'Show password'}
          android_ripple={{ color: authColors.brandSoft, borderless: true }}
          className="h-[44px] w-[44px] items-center justify-center rounded-[12px]"
        >
          <AuthIcon name={visible ? 'eyeOff' : 'eye'} color={authColors.textMuted} size={24} />
        </Pressable>
      }
    />
  );
});

/** Form-level error banner (`.fbanner`). */
export function BlueAuthBanner({ message }: { message: string }) {
  return (
    <View
      accessibilityRole="alert"
      accessibilityLiveRegion="polite"
      className="mt-[16px] flex-row items-start gap-[10px] rounded-[14px] bg-auth-error-soft px-[14px] py-[12px]"
    >
      <View className="mt-[1px]">
        <AuthIcon name="alert" color={authColors.error} />
      </View>
      <Text className="flex-1 font-manrope-semibold text-[13px] leading-[19px] text-auth-error">{message}</Text>
    </View>
  );
}
