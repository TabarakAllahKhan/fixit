import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { BottomSheet } from '@/components/profile/BottomSheet';
import { LottieIcon } from '@/components/profile/LottieIcon';
import { authColors, profileBlueShadows } from '@/constants/theme';

interface Props {
  visible: boolean;
  signingOut: boolean;
  onConfirm: () => void;
  onClose: () => void;
}

export function SignOutSheet({ visible, signingOut, onConfirm, onClose }: Props) {
  // Once sign-out starts it cannot be cancelled, so the sheet stays put.
  const close = () => {
    if (!signingOut) onClose();
  };

  return (
    <BottomSheet visible={visible} onRequestClose={close} swipeEnabled={!signingOut}>
      <View className="mt-[8px] h-[96px] w-[96px] items-center justify-center self-center rounded-[32px] bg-auth-error-soft">
        <LottieIcon name="signOut" size={88} />
      </View>
      <Text
        accessibilityRole="header"
        className="mt-[16px] text-center font-manrope-bold text-[22px] leading-[30px] tracking-[-0.22px] text-auth-text"
      >
        Sign out?
      </Text>
      <Text className="mt-[8px] max-w-[280px] self-center text-center font-manrope-medium text-[14px] leading-[21px] text-auth-text-secondary">
        You will need to sign in again to use Fixit on this device.
      </Text>

      <View className="mt-[24px] gap-[8px]">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Sign out"
          accessibilityState={{ disabled: signingOut, busy: signingOut }}
          disabled={signingOut}
          onPress={onConfirm}
          className="min-h-[48px] w-full flex-row items-center justify-center gap-[8px] rounded-[16px] bg-auth-error active:opacity-80"
          style={profileBlueShadows.danger}
        >
          {signingOut ? <ActivityIndicator size="small" color={authColors.onBrand} /> : null}
          <Text className="font-manrope-bold text-[15px] leading-[20px] text-on-brand">Sign out</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Cancel"
          accessibilityState={{ disabled: signingOut }}
          disabled={signingOut}
          onPress={close}
          className="min-h-[48px] w-full items-center justify-center rounded-[16px] bg-auth-background active:opacity-70"
        >
          <Text className="font-manrope-bold text-[15px] leading-[20px] text-auth-text">Cancel</Text>
        </Pressable>
      </View>
    </BottomSheet>
  );
}
