import { forwardRef, useState } from 'react';
import { Pressable, Text, TextInput, View, type TextInputProps } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { monoFontFamily } from '@/components/appliances/session-tones';
import { AuthIcon } from '@/components/auth/AuthIcon';
import type { AuthTextInputRef } from '@/components/auth/AuthTextField';
import { authColors, authShadows } from '@/constants/theme';
import type { ReadingState } from '@/lib/sticker-scan';

const BADGES = {
  read: { text: '✓ READ', box: 'bg-auth-success-soft', label: 'text-auth-success' },
  check: { text: '! CHECK IT', box: 'bg-auth-warning-soft', label: 'text-auth-warning' },
  edited: { text: '✓ EDITED', box: 'bg-auth-success-soft', label: 'text-auth-success' },
} as const;

interface Props extends Omit<TextInputProps, 'style'> {
  label: string;
  optional?: boolean;
  error?: string | null;
  hint?: string | null;
  /** State of a value filled in from a sticker scan. */
  reading?: ReadingState;
  /** Model numbers are compared character by character. */
  mono?: boolean;
  /** Shows a clear button while the field holds text. */
  onClear?: () => void;
  /** Dashed outline drawing attention to an empty field. */
  cue?: boolean;
}

/** Field of the blue intake sheet (mockup `intake-final`: `.field` / `.input`). */
export const IntakeField = forwardRef<AuthTextInputRef, Props>(function IntakeField(
  { label, optional = false, error, hint, reading = null, mono = false, onClear, cue = false, onFocus, onBlur, multiline, value, ...props },
  ref,
) {
  const [focused, setFocused] = useState(false);
  const badge = reading ? BADGES[reading] : null;
  const accessibleLabel = optional ? `${label} (optional)` : label;

  const box = error
    ? 'border-auth-error bg-auth-error-wash'
    : focused
      ? 'border-auth-brand bg-auth-surface'
      : reading === 'check'
        ? 'border-auth-warning-border bg-auth-warning-wash'
        : reading === 'read'
          ? 'border-auth-success-border bg-auth-success-wash'
          : cue
            ? 'border-dashed border-auth-brand bg-auth-surface'
            : 'border-auth-border bg-auth-surface';

  return (
    <View>
      <View className="mb-[8px] min-h-[22px] flex-row items-center justify-between gap-[8px]">
        <Text className="flex-1 font-manrope-bold text-[13px] leading-[18px] text-auth-text">
          {label}
          {optional ? <Text className="font-manrope-semibold text-auth-text-muted"> (optional)</Text> : null}
        </Text>
        {badge ? (
          <View className={`h-[22px] justify-center rounded-[8px] px-[8px] ${badge.box}`}>
            <Text className={`font-manrope-bold text-[10.5px] leading-[14px] ${badge.label}`}>{badge.text}</Text>
          </View>
        ) : null}
      </View>

      <View
        className={`flex-row gap-[8px] rounded-field border-[1.5px] px-[14px] ${
          multiline ? 'min-h-[112px] items-stretch' : 'min-h-[52px] items-center'
        } ${box}`}
        style={focused && !error ? authShadows.focusRing : undefined}
      >
        <TextInput
          ref={ref}
          {...props}
          value={value}
          multiline={multiline}
          placeholderTextColor={authColors.textMuted}
          selectionColor={authColors.brand}
          accessibilityLabel={accessibleLabel}
          accessibilityHint={error ?? hint ?? undefined}
          className={`min-w-0 flex-1 text-auth-text outline-none ${
            multiline ? 'py-[14px] text-[14px] leading-[21px]' : 'h-[49px] py-[0px] text-[15px]'
          } ${mono && value ? 'font-semibold tracking-[0.5px]' : 'font-manrope-semibold'}`}
          style={mono && value ? { fontFamily: monoFontFamily } : undefined}
          onFocus={(event) => {
            setFocused(true);
            onFocus?.(event);
          }}
          onBlur={(event) => {
            setFocused(false);
            onBlur?.(event);
          }}
        />
        {onClear && value ? (
          <Pressable
            onPress={onClear}
            disabled={props.editable === false}
            accessibilityRole="button"
            accessibilityLabel={`Clear ${label.toLowerCase()}`}
            className="mr-[-12px] h-[44px] w-[44px] items-center justify-center rounded-[12px]"
          >
            <Ionicons name="close" size={18} color={authColors.textMuted} />
          </Pressable>
        ) : reading === 'read' ? (
          <AuthIcon name="check" color={authColors.success} size={22} strokeWidth={2.2} />
        ) : null}
      </View>

      {error ? (
        <FieldNote tone="error" text={error} />
      ) : hint ? (
        <FieldNote tone={cue ? 'cue' : reading === 'check' ? 'warning' : reading === 'read' ? 'success' : 'muted'} text={hint} />
      ) : null}
    </View>
  );
});

const NOTE_TONES = {
  muted: 'font-manrope-medium text-auth-text-muted',
  success: 'font-manrope-semibold text-auth-success',
  warning: 'font-manrope-semibold text-auth-warning',
  error: 'font-manrope-semibold text-auth-error',
  cue: 'font-manrope-bold text-auth-brand-pressed',
} as const;

function FieldNote({ tone, text }: { tone: keyof typeof NOTE_TONES; text: string }) {
  const icon = tone === 'error' ? authColors.error : tone === 'warning' ? authColors.warning : null;
  return (
    <View className="mt-[6px] flex-row items-start gap-[6px]" accessibilityLiveRegion="polite">
      {icon ? <AuthIcon name="alert" color={icon} size={16} /> : null}
      <Text className={`flex-1 text-[12px] leading-[17px] ${NOTE_TONES[tone]}`}>{text}</Text>
    </View>
  );
}
