import { Text, View } from 'react-native';
import { AuthIcon } from '@/components/auth/AuthIcon';
import { Entrance } from '@/components/home/motion';
import { authColors, toastMotion } from '@/constants/theme';

/** Mockup `.toast`: a dark pill with a green tick, floating above the composer. */
export function ChatToast({ message, bottom }: { message: string; bottom: number }) {
  return (
    <View pointerEvents="none" className="absolute left-[16px] right-[16px]" style={{ bottom }}>
      <Entrance spec={toastMotion.enter}>
        <View
          accessibilityLiveRegion="polite"
          className="flex-row items-center gap-[10px] rounded-[16px] bg-auth-text px-[14px] py-[10px]"
          style={{ boxShadow: '0px 14px 30px 0px rgba(5, 14, 40, 0.35)' }}
        >
          <View className="h-[24px] w-[24px] items-center justify-center rounded-full bg-auth-success-bright">
            <AuthIcon name="check" size={16} strokeWidth={2.6} color={authColors.onBrand} />
          </View>
          <Text className="shrink font-manrope-semibold text-[13px] leading-[18px] text-on-brand">{message}</Text>
        </View>
      </Entrance>
    </View>
  );
}
