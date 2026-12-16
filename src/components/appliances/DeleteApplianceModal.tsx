import { ActivityIndicator, Modal, Pressable, ScrollView, Text, View } from 'react-native';
import { LottieIcon } from '@/components/profile/LottieIcon';
import { authColors, detailsShadows } from '@/constants/theme';

interface Props {
  visible: boolean;
  /** "Samsung (model WW90T534DAW)" style name, from describeAppliance. */
  applianceName: string;
  /** Sessions that go with the appliance (shown so the cascade is never a surprise). */
  diagnosisCount: number;
  deleting: boolean;
  /** Failure from the last attempt; the confirm button then reads "Try again". */
  error: string | null;
  onConfirm: () => void;
  onCancel: () => void;
}

function cascadeCopy(count: number): string {
  const history =
    count === 0
      ? 'This permanently deletes this appliance.'
      : count === 1
        ? 'This permanently deletes the appliance and its 1 diagnosis and chat.'
        : `This permanently deletes the appliance and all ${count} of its diagnoses and their chats.`;
  return `${history} This cannot be undone.`;
}

/** Delete confirmation: names the appliance and states that its whole history goes with it. */
export function DeleteApplianceModal({
  visible,
  applianceName,
  diagnosisCount,
  deleting,
  error,
  onConfirm,
  onCancel,
}: Props) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={deleting ? undefined : onCancel} statusBarTranslucent>
      <View className="flex-1 items-center justify-center bg-details-scrim px-[24px]">
        <View
          accessibilityViewIsModal
          className="max-h-[90%] w-full max-w-[420px] rounded-[28px] bg-auth-surface"
          style={detailsShadows.dialog}
        >
          <ScrollView bounces={false} contentContainerClassName="p-[22px]" showsVerticalScrollIndicator={false}>
            <View className="h-[56px] w-[56px] items-center justify-center rounded-full bg-auth-error-soft">
              <LottieIcon name="trash" size={48} />
            </View>
            <Text
              accessibilityRole="header"
              className="mt-[14px] font-manrope-bold text-[21px] leading-[29px] tracking-[-0.21px] text-auth-text"
            >
              Delete {applianceName}?
            </Text>
            <Text className="mt-[6px] font-manrope-medium text-[14px] leading-[21px] text-auth-text-secondary">
              {cascadeCopy(diagnosisCount)}
            </Text>
            {error ? (
              <Text accessibilityLiveRegion="polite" className="mt-[8px] font-manrope-semibold text-[13px] leading-[18px] text-auth-error">
                {error}
              </Text>
            ) : null}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={error ? 'Try deleting again' : 'Delete appliance'}
              accessibilityState={{ disabled: deleting, busy: deleting }}
              disabled={deleting}
              onPress={onConfirm}
              className={`mt-[18px] h-[52px] flex-row items-center justify-center gap-[8px] rounded-full bg-auth-error ${
                deleting ? 'opacity-60' : ''
              }`}
            >
              {deleting ? <ActivityIndicator size="small" color={authColors.onBrand} /> : null}
              <Text className="font-manrope-bold text-[15px] leading-[20px] text-on-brand">
                {deleting ? 'Deleting…' : error ? 'Try again' : 'Delete appliance'}
              </Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Cancel"
              disabled={deleting}
              onPress={onCancel}
              className={`mt-[10px] h-[52px] items-center justify-center rounded-full border-[1.5px] border-details-outline ${
                deleting ? 'opacity-40' : ''
              }`}
            >
              <Text className="font-manrope-bold text-[15px] leading-[20px] text-auth-text">Cancel</Text>
            </Pressable>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}
