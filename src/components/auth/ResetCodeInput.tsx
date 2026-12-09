import { Text, TextInput, View } from 'react-native';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { colors } from '@/constants/theme';
import { CODE_LENGTH } from '@/lib/password-reset';

interface Props {
  value: string;
  onChangeText: (value: string) => void;
  onSubmitEditing: () => void;
  error?: string | null;
  editable?: boolean;
}

const BOXES = Array.from({ length: CODE_LENGTH }, (_, index) => index);

/**
 * Six digit boxes (Penpot "auth / code-input"). One nearly invisible input
 * covers them, so typing advances by itself, paste and one-time-code autofill
 * fill every box, and screen readers hear a single field.
 */
export function ResetCodeInput({ value, onChangeText, onSubmitEditing, error, editable = true }: Props) {
  const hasError = Boolean(error);

  return (
    <View className={`gap-[8px] ${editable ? '' : 'opacity-60'}`}>
      <View className="relative">
        <View
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          className="flex-row gap-[8px]"
        >
          {BOXES.map((index) => {
            const digit = value[index];
            const active = editable && !hasError && index === value.length;
            const look = hasError
              ? 'border-2 border-error bg-error-soft'
              : digit
                ? 'border-2 border-brand bg-brand-soft'
                : active
                  ? 'border-2 border-brand bg-surface'
                  : 'border border-border-input bg-surface';

            return (
              <View key={index} className={`h-[56px] flex-1 items-center justify-center rounded-field ${look}`}>
                {digit ? (
                  <Text className="font-manrope-bold text-title-compact text-primary">{digit}</Text>
                ) : active ? (
                  <View className="h-[24px] w-[2px] bg-brand" />
                ) : null}
              </View>
            );
          })}
        </View>

        {/* No maxLength: it would cut a pasted "482 913" before the spaces are removed. */}
        <TextInput
          value={value}
          onChangeText={onChangeText}
          onSubmitEditing={onSubmitEditing}
          editable={editable}
          selection={{ start: value.length, end: value.length }}
          keyboardType="number-pad"
          returnKeyType="done"
          autoComplete="one-time-code"
          textContentType="oneTimeCode"
          autoCorrect={false}
          caretHidden
          accessibilityLabel="6-digit code"
          accessibilityHint={error ?? undefined}
          className="absolute inset-[0px] opacity-[0.01]"
        />
      </View>

      {error ? (
        <View accessibilityRole="alert" accessibilityLiveRegion="polite" className="flex-row items-start gap-[8px]">
          <MaterialCommunityIcons name="alert-circle-outline" size={20} color={colors.errorStrong} />
          <Text className="flex-1 font-manrope-medium text-label text-error-strong">{error}</Text>
        </View>
      ) : null}
    </View>
  );
}
