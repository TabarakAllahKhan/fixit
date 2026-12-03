import { useCallback, useRef } from 'react';
import { Pressable, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { BottomSheet } from '@/components/profile/BottomSheet';
import { colors } from '@/constants/theme';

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
      <View className="gap-1 pt-2">
        <Text accessibilityRole="header" className="font-manrope-bold text-section-title text-primary">
          Profile photo
        </Text>
        <Text className="font-manrope-medium text-body-sm text-secondary">Saved only on this device.</Text>
      </View>

      <View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Choose from library"
          onPress={() => {
            chooseAfterClose.current = true;
            onClose();
          }}
          className="min-h-[56px] flex-row items-center gap-4 active:opacity-70"
        >
          <Ionicons name="image-outline" size={24} color={colors.brand} />
          <Text className="flex-1 font-manrope-bold text-card-title text-primary">Choose from library</Text>
        </Pressable>
        {hasPhoto ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Remove photo"
            onPress={() => {
              onRemove();
              onClose();
            }}
            className="min-h-[56px] flex-row items-center gap-4 border-t border-border active:opacity-70"
          >
            <Ionicons name="trash-outline" size={24} color={colors.errorStrong} />
            <Text className="flex-1 font-manrope-bold text-card-title text-error-strong">Remove photo</Text>
          </Pressable>
        ) : null}
      </View>
    </BottomSheet>
  );
}
