import { forwardRef, useEffect, useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View, type TextInputProps } from 'react-native';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import type { AuthTextInputRef } from '@/components/auth/AuthTextField';
import { authMotion, colors, shadows } from '@/constants/theme';

type IconName = React.ComponentProps<typeof MaterialCommunityIcons>['name'];

interface Props extends Omit<TextInputProps, 'style'> {
  label: string;
  error?: string | null;
  icon?: IconName;
  trailing?: ReactNode;
}

/**
 * Auth text field (Penpot component "auth/text-field": Default / Focused /
 * Error). 48dp input, 16 radius, 1dp border-input at rest; focus fades in a
 * 2dp brand outline + 4dp brand-soft ring on the UI thread. Outlines are
 * overlays, so focusing never shifts the text by a pixel.
 */
export const AuthFormField = forwardRef<AuthTextInputRef, Props>(function AuthFormField(
  { label, error, icon, trailing, onFocus, onBlur, ...props },
  ref,
) {
  const reduceMotion = useReducedMotion();
  const [focused, setFocused] = useState(false);
  const focus = useSharedValue(0);
  const hasError = Boolean(error);

  useEffect(() => {
    const target = focused && !hasError ? 1 : 0;
    focus.value = reduceMotion ? target : withTiming(target, { duration: authMotion.field.duration });
  }, [focused, hasError, reduceMotion, focus]);

  const focusStyle = useAnimatedStyle(() => ({ opacity: focus.value }));
  const iconColor = hasError ? colors.error : focused ? colors.brand : colors.textMuted;

  return (
    <View className="gap-[8px]">
      <Text
        className={`font-manrope-semibold text-label ${hasError ? 'text-error-strong' : 'text-primary'}`}
      >
        {label}
      </Text>

      <View className="relative">
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, focusStyle]}>
          <View className="flex-1 rounded-field" style={shadows.focusRing} />
        </Animated.View>
        <View
          className={`min-h-[48px] flex-row items-center gap-[8px] rounded-field border border-border-input bg-surface pl-[16px] ${
            trailing ? 'pr-[0px]' : 'pr-[16px]'
          }`}
        >
          {icon ? <MaterialCommunityIcons name={icon} size={20} color={iconColor} /> : null}
          <TextInput
            ref={ref}
            {...props}
            placeholderTextColor={colors.textSecondary}
            selectionColor={colors.brand}
            accessibilityLabel={props.accessibilityLabel ?? label}
            className="min-h-[48px] flex-1 py-[12px] font-manrope-medium text-body-lg text-primary outline-none"
            onFocus={(event) => {
              setFocused(true);
              onFocus?.(event);
            }}
            onBlur={(event) => {
              setFocused(false);
              onBlur?.(event);
            }}
          />
          {trailing}
        </View>
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, focusStyle]}>
          <View className="flex-1 rounded-field border-2 border-brand" />
        </Animated.View>
        {hasError ? (
          <View pointerEvents="none" className="absolute inset-[0px] rounded-field border-2 border-error" />
        ) : null}
      </View>

      {error ? (
        <View className="flex-row items-start gap-[8px]">
          <MaterialCommunityIcons name="alert-circle-outline" size={16} color={colors.errorStrong} />
          <Text className="flex-1 font-manrope-medium text-label text-error-strong">{error}</Text>
        </View>
      ) : null}
    </View>
  );
});

type PasswordProps = Omit<Props, 'secureTextEntry' | 'trailing'>;

/** Password variant with the 48dp show/hide toggle ("auth/password-toggle"). */
export const AuthPasswordField = forwardRef<AuthTextInputRef, PasswordProps>(function AuthPasswordField(
  { icon = 'lock-outline', ...props },
  ref,
) {
  const [visible, setVisible] = useState(false);

  return (
    <AuthFormField
      ref={ref}
      {...props}
      icon={icon}
      secureTextEntry={!visible}
      autoCapitalize="none"
      autoCorrect={false}
      trailing={
        <Pressable
          onPress={() => setVisible((current) => !current)}
          accessibilityRole="button"
          accessibilityLabel={visible ? 'Hide password' : 'Show password'}
          android_ripple={{ color: colors.brandSoft, borderless: true }}
          className="h-[48px] w-[48px] items-center justify-center rounded-full"
        >
          <MaterialCommunityIcons
            name={visible ? 'eye-off-outline' : 'eye-outline'}
            size={20}
            color={colors.textSecondary}
          />
        </Pressable>
      }
    />
  );
});
