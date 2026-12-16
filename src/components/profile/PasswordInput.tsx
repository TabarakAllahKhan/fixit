import { forwardRef, useState } from 'react';
import { Pressable, Text, TextInput, View, type TextInputInstance, type TextInputProps } from 'react-native';
import { AuthIcon, type AuthIconName } from '@/components/auth/AuthIcon';
import { authColors, authShadows } from '@/constants/theme';

interface Props extends Omit<TextInputProps, 'style' | 'secureTextEntry'> {
  label: string;
  icon: AuthIconName;
  error: string | null;
  /** Small text at the end of the label row, e.g. "5 / 8". */
  count?: string | null;
  /** Less space above the field, for screens with little height. */
  tight?: boolean;
}

/** Mockup `password.html`, Concept B `.pwf`: a filled 54dp field inside the white card. */
export const PasswordInput = forwardRef<TextInputInstance, Props>(function PasswordInput(
  { label, icon, error, count, tight, onFocus, onBlur, ...props },
  ref,
) {
  const [visible, setVisible] = useState(false);
  const [focused, setFocused] = useState(false);
  const tone = error
    ? 'border-auth-error bg-auth-error-wash'
    : focused
      ? 'border-auth-brand bg-auth-surface'
      : 'border-auth-background bg-auth-background';

  return (
    <View className={tight ? 'mt-[10px]' : 'mt-[18px]'}>
      <View className="mb-[8px] flex-row items-center justify-between">
        <Text className="font-manrope-bold text-[13px] leading-[18px] text-auth-text">{label}</Text>
        {count ? <Text className="font-manrope-bold text-[11.5px] leading-[16px] text-auth-error">{count}</Text> : null}
      </View>
      <View
        className={`min-h-[54px] flex-row items-center gap-[8px] rounded-[16px] border-[1.5px] pl-[14px] pr-[6px] ${tone} ${
          props.editable === false ? 'opacity-55' : ''
        }`}
        style={focused && !error ? authShadows.focusRing : undefined}
      >
        <AuthIcon name={icon} color={error ? authColors.error : authColors.textMuted} />
        <TextInput
          ref={ref}
          {...props}
          secureTextEntry={!visible}
          autoCapitalize="none"
          autoCorrect={false}
          maxLength={128}
          placeholderTextColor={authColors.textMuted}
          selectionColor={authColors.brand}
          accessibilityLabel={label}
          className="min-h-[50px] min-w-0 flex-1 font-manrope-semibold text-[15px] text-auth-text"
          onFocus={(event) => {
            setFocused(true);
            onFocus?.(event);
          }}
          onBlur={(event) => {
            setFocused(false);
            onBlur?.(event);
          }}
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${visible ? 'Hide' : 'Show'} ${label.toLowerCase()}`}
          onPress={() => setVisible((current) => !current)}
          className={`h-[44px] w-[44px] items-center justify-center rounded-[12px] active:opacity-60 ${
            visible ? 'bg-auth-brand-soft' : ''
          }`}
        >
          <AuthIcon
            name={visible ? 'eyeOff' : 'eye'}
            color={visible ? authColors.brand : authColors.textMuted}
            size={24}
          />
        </Pressable>
      </View>
      {error ? (
        <View accessibilityLiveRegion="polite" className="mt-[6px] flex-row items-center gap-[6px]">
          <AuthIcon name="alert" color={authColors.error} size={16} strokeWidth={2.2} />
          <Text className="flex-1 font-manrope-bold text-[12.5px] leading-[17px] text-auth-error">{error}</Text>
        </View>
      ) : null}
    </View>
  );
});
