import { ActivityIndicator, Modal, Pressable, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { colors, shadows } from '@/constants/theme';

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

/** Penpot "09 Delete confirmation": names the appliance and states that its whole history goes with it. */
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
      <View className="flex-1 items-center justify-center bg-heading/50 px-6">
        <View
          accessibilityViewIsModal
          className="w-full max-w-[420px] gap-4 rounded-hero bg-surface p-6"
          style={shadows.menu}
        >
          <View className="h-12 w-12 items-center justify-center rounded-pill bg-error-soft">
            <Ionicons name="trash-outline" size={22} color={colors.errorStrong} />
          </View>
          <Text accessibilityRole="header" className="font-manrope-bold text-hero-title text-primary">
            Delete {applianceName}?
          </Text>
          <Text className="font-manrope-medium text-body text-secondary">{cascadeCopy(diagnosisCount)}</Text>
          {error ? (
            <Text accessibilityLiveRegion="polite" className="font-manrope-semibold text-body-sm text-error-strong">
              {error}
            </Text>
          ) : null}
          <View className="gap-2">
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={error ? 'Try deleting again' : 'Delete appliance'}
              accessibilityState={{ disabled: deleting, busy: deleting }}
              disabled={deleting}
              onPress={onConfirm}
              className={`h-[52px] flex-row items-center justify-center gap-2 rounded-pill bg-error-strong ${
                deleting ? 'opacity-60' : ''
              }`}
            >
              {deleting ? <ActivityIndicator size="small" color={colors.white} /> : null}
              <Text className="font-manrope-bold text-card-title text-on-brand">
                {deleting ? 'Deleting…' : error ? 'Try again' : 'Delete appliance'}
              </Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Cancel"
              disabled={deleting}
              onPress={onCancel}
              className={`h-[52px] items-center justify-center rounded-pill border border-line-strong ${
                deleting ? 'opacity-40' : ''
              }`}
            >
              <Text className="font-manrope-bold text-card-title text-primary">Cancel</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}
