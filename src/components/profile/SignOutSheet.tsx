import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { BottomSheet } from '@/components/profile/BottomSheet';
import { colors } from '@/constants/theme';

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
      <View className="items-center gap-2 py-4">
        <Ionicons name="log-out-outline" size={32} color={colors.errorStrong} />
        <Text accessibilityRole="header" className="font-manrope-bold text-username text-primary">
          Sign out?
        </Text>
        <Text className="max-w-[280px] text-center font-manrope-medium text-body text-secondary">
          You will need to sign in again to use Fixit on this device.
        </Text>
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Sign out"
        accessibilityState={{ disabled: signingOut, busy: signingOut }}
        disabled={signingOut}
        onPress={onConfirm}
        className="h-[52px] w-full flex-row items-center justify-center gap-2 rounded-card bg-error-strong active:opacity-80"
      >
        {signingOut ? <ActivityIndicator size="small" color={colors.white} /> : null}
        <Text className="font-manrope-bold text-body-lg text-on-brand">Sign out</Text>
      </Pressable>
    </BottomSheet>
  );
}
