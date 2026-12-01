import { Text, View } from 'react-native';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { colors } from '@/constants/theme';

interface Props {
  message: string;
  tone?: 'error' | 'success';
}

/**
 * Inline form message (Penpot "auth/form-message": Error / Success). Error
 * text uses error-strong (5.2:1 on error-soft); success uses brand-pressed on
 * brand-soft (7.4:1).
 */
export function AuthNotice({ message, tone = 'error' }: Props) {
  const isError = tone === 'error';

  return (
    <View
      accessibilityRole="alert"
      accessibilityLiveRegion="polite"
      className={`flex-row items-start gap-[8px] rounded-field p-[16px] ${isError ? 'bg-error-soft' : 'bg-brand-soft'}`}
    >
      <MaterialCommunityIcons
        name={isError ? 'alert-circle-outline' : 'check-circle-outline'}
        size={20}
        color={isError ? colors.errorStrong : colors.brandPressed}
      />
      <Text
        className={`flex-1 font-manrope-medium text-body ${isError ? 'text-error-strong' : 'text-brand-pressed'}`}
      >
        {message}
      </Text>
    </View>
  );
}
