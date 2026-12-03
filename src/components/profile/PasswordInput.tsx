import { forwardRef, useState } from 'react';
import { Pressable, Text, TextInput, View, type TextInputInstance, type TextInputProps } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { colors } from '@/constants/theme';

interface Props extends Omit<TextInputProps, 'style' | 'secureTextEntry'> {
  label: string;
  error: string | null;
  hint?: string;
}

/** Penpot "Profile — 02" password field: 54dp, 3:1 outline, 44dp visibility toggle. */
export const PasswordInput = forwardRef<TextInputInstance, Props>(function PasswordInput(
  { label, error, hint, onFocus, onBlur, ...props },
  ref,
) {
  const [visible, setVisible] = useState(false);
  const [focused, setFocused] = useState(false);
  const tone = error
    ? 'border-error-strong bg-error-soft'
    : `bg-surface ${focused ? 'border-brand' : 'border-border-input'}`;

  return (
    <View className="gap-2">
      <Text className={`font-manrope-semibold text-label ${error ? 'text-error-strong' : 'text-primary'}`}>{label}</Text>
      <View className={`min-h-[54px] flex-row items-center gap-3 rounded-[14px] border-[1.5px] pl-4 pr-1 ${tone}`}>
        <Ionicons name="lock-closed-outline" size={20} color={error ? colors.errorStrong : colors.textSecondary} />
        <TextInput
          ref={ref}
          {...props}
          secureTextEntry={!visible}
          autoCapitalize="none"
          autoCorrect={false}
          maxLength={128}
          placeholderTextColor={colors.textSecondary}
          selectionColor={colors.brand}
          accessibilityLabel={label}
          className="min-h-[50px] min-w-0 flex-1 font-manrope-medium text-[16px] text-primary"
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
          className="h-11 w-11 items-center justify-center rounded-pill active:opacity-60"
        >
          <Ionicons name={visible ? 'eye-off-outline' : 'eye-outline'} size={20} color={colors.textSecondary} />
        </Pressable>
      </View>
      {error ? (
        <View accessibilityLiveRegion="polite" className="flex-row items-start gap-2">
          <Ionicons name="alert-circle-outline" size={16} color={colors.errorStrong} />
          <Text className="flex-1 font-manrope-medium text-body-sm text-error-strong">{error}</Text>
        </View>
      ) : hint ? (
        <Text className="font-manrope-medium text-body-sm text-secondary">{hint}</Text>
      ) : null}
    </View>
  );
});
