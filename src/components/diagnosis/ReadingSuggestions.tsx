import { Pressable, StyleSheet, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { colors } from '@/constants/theme';

interface Props {
  /** What the readings are, e.g. "model number". */
  fieldLabel: string;
  suggestions: readonly string[];
  /** The field's current value; a matching suggestion shows as chosen. */
  value: string;
  onSelect: (suggestion: string) => void;
  disabled?: boolean;
}

/**
 * Uncertain sticker readings, offered as choices. Nothing is filled in until
 * the user taps one, and the field stays editable afterwards.
 */
export function ReadingSuggestions({ fieldLabel, suggestions, value, onSelect, disabled = false }: Props) {
  if (suggestions.length === 0) return null;
  const current = value.trim();

  return (
    <View className="gap-2">
      <Text className="font-manrope-medium text-[13px] leading-[18px] text-secondary">
        We could not read the {fieldLabel} clearly. Tap a reading only if it matches your sticker exactly.
      </Text>
      <View className="flex-row flex-wrap gap-2">
        {suggestions.map((suggestion) => {
          const chosen = suggestion === current;
          return (
            <Pressable
              key={suggestion}
              accessibilityRole="button"
              accessibilityLabel={`Use ${suggestion} as the ${fieldLabel}`}
              accessibilityState={{ selected: chosen, disabled }}
              disabled={disabled}
              onPress={() => onSelect(suggestion)}
              hitSlop={4}
              className={`min-h-[40px] flex-row items-center gap-1.5 rounded-[10px] border px-3 ${
                chosen ? 'border-primary bg-primary-soft' : 'border-line-strong bg-surface'
              } ${disabled ? 'opacity-50' : ''}`}
              style={({ pressed }) => (pressed && !disabled ? styles.pressed : undefined)}
            >
              {chosen ? <Ionicons name="checkmark" size={16} color={colors.primary} /> : null}
              <Text className="font-manrope-semibold text-[14px] leading-5 text-heading">{suggestion}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  pressed: { backgroundColor: colors.primarySoft },
});
