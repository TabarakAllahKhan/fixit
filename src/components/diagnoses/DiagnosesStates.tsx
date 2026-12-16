import { ActivityIndicator, Text, View } from 'react-native';
import { AppIconImage } from '@/components/auth/AppIconImage';
import { AuthIcon } from '@/components/auth/AuthIcon';
import { PressableScale } from '@/components/home/motion';
import { authColors, detailsShadows, homeBlueShadows } from '@/constants/theme';

export function DiagnosesLoading() {
  return (
    <View accessibilityRole="progressbar" accessibilityLabel="Loading your diagnoses" className="items-center py-[48px]">
      <ActivityIndicator color={authColors.brand} />
    </View>
  );
}

export function DiagnosesError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <View className="items-center gap-[8px] rounded-[22px] border border-details-error-border bg-auth-error-soft p-[22px]">
      <View className="h-[48px] w-[48px] items-center justify-center rounded-full bg-auth-surface">
        <AuthIcon name="alert" color={authColors.error} size={24} />
      </View>
      <Text className="text-center font-manrope-bold text-[16px] leading-[22px] text-auth-error">Couldn’t load your diagnoses</Text>
      <Text numberOfLines={3} className="text-center font-manrope-medium text-[13.5px] leading-[20px] text-auth-text">
        {message}
      </Text>
      <PressableScale
        accessibilityRole="button"
        accessibilityLabel="Retry loading diagnoses"
        onPress={onRetry}
        className="mt-[6px] min-h-[44px] justify-center rounded-full border-[1.5px] border-auth-error bg-auth-surface px-[20px]"
      >
        <Text className="font-manrope-bold text-[14px] leading-[19px] text-auth-error">Retry</Text>
      </PressableScale>
    </View>
  );
}

export function DiagnosesEmpty() {
  return (
    <View className="items-center gap-[8px] rounded-[22px] bg-auth-surface px-[22px] py-[26px]" style={homeBlueShadows.card}>
      <View className="h-[56px] w-[56px] rounded-[14px]" style={detailsShadows.appIcon}>
        <AppIconImage size={56} radius={14} />
      </View>
      <Text className="mt-[6px] font-manrope-bold text-[17px] leading-[23px] text-auth-text">No diagnoses yet</Text>
      <Text className="text-center font-manrope-medium text-[13.5px] leading-[20px] text-auth-text-secondary">
        Start a scan or enter details and your diagnoses will be listed here.
      </Text>
    </View>
  );
}
