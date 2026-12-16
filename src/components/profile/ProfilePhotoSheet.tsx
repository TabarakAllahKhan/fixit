import { useCallback, useRef } from 'react';
import { Pressable, Text, View } from 'react-native';
import { BottomSheet } from '@/components/profile/BottomSheet';
import { LottieIcon } from '@/components/profile/LottieIcon';
import { ProfileIcon } from '@/components/profile/ProfileIcon';
import { authColors } from '@/constants/theme';

interface Props {
  visible: boolean;
  hasPhoto: boolean;
  onChoose: () => void;
  onRemove: () => void;
  onClose: () => void;
}

export function ProfilePhotoSheet({ visible, hasPhoto, onChoose, onRemove, onClose }: Props) {
  // The system picker cannot open over a Modal, so it waits for the sheet to go.
  const chooseAfterClose = useRef(false);

  const handleClosed = useCallback(() => {
    if (!chooseAfterClose.current) return;
    chooseAfterClose.current = false;
    onChoose();
  }, [onChoose]);

  return (
    <BottomSheet visible={visible} onRequestClose={onClose} onClosed={handleClosed}>
      <View className="mt-[8px] h-[96px] w-[96px] items-center justify-center self-center rounded-[32px] bg-auth-brand-soft">
        <LottieIcon name="photo" size={88} />
      </View>
      <Text
        accessibilityRole="header"
        className="mt-[16px] text-center font-manrope-bold text-[22px] leading-[30px] tracking-[-0.22px] text-auth-text"
      >
        Profile photo
      </Text>
      <View className="mt-[8px] flex-row items-center justify-center gap-[6px]">
        <ProfileIcon name="shield" size={16} strokeWidth={2.2} color={authColors.textMuted} />
        <Text className="font-manrope-semibold text-[12px] leading-[16px] text-auth-text-muted">
          Saved only on this device.
        </Text>
      </View>

      <View className="mt-[24px] gap-[8px]">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Choose from library"
          onPress={() => {
            chooseAfterClose.current = true;
            onClose();
          }}
          className="min-h-[56px] flex-row items-center gap-[12px] rounded-[18px] bg-auth-background px-[16px] active:opacity-70"
        >
          <ProfileIcon name="image" color={authColors.brand} />
          <Text className="flex-1 font-manrope-bold text-[15px] leading-[20px] text-auth-text">Choose from library</Text>
        </Pressable>
        {hasPhoto ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Remove photo"
            onPress={() => {
              onRemove();
              onClose();
            }}
            className="min-h-[56px] flex-row items-center gap-[12px] rounded-[18px] bg-auth-background px-[16px] active:opacity-70"
          >
            <ProfileIcon name="trash" color={authColors.error} />
            <Text className="flex-1 font-manrope-bold text-[15px] leading-[20px] text-auth-error">Remove photo</Text>
          </Pressable>
        ) : null}
      </View>

      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Cancel"
        onPress={onClose}
        className="mt-[16px] min-h-[48px] w-full items-center justify-center rounded-[16px] bg-auth-background active:opacity-70"
      >
        <Text className="font-manrope-bold text-[15px] leading-[20px] text-auth-text">Cancel</Text>
      </Pressable>
    </BottomSheet>
  );
}
