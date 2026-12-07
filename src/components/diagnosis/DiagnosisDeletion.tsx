import { ActivityIndicator, Modal, Pressable, ScrollView, Text, useWindowDimensions, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, shadows } from '@/constants/theme';
import type { DeleteDiagnosisController } from '@/hooks/useDeleteDiagnosis';
import { getMenuPosition } from '@/lib/diagnosis-deletion';

/** Menu card: 8 + 48 + 8. */
const MENU_HEIGHT = 64;

interface Props {
  controller: DeleteDiagnosisController;
  /** Chat only: a reply is being generated for the session being deleted. */
  replying?: boolean;
}

/**
 * The delete menu and confirmation (Penpot "Delete — 01…08"). One Modal holds
 * both so iOS never has to swap one modal for another. Cancel and Android Back
 * close the confirmation; the backdrop does not, matching appliance delete.
 */
export function DiagnosisDeletion({ controller, replying = false }: Props) {
  const { stage, deleting, error, askDelete, close, confirm } = controller;
  const window = useWindowDimensions();
  const insets = useSafeAreaInsets();

  return (
    <Modal
      visible={stage.step !== 'closed'}
      transparent
      animationType="fade"
      onRequestClose={close}
      statusBarTranslucent
      navigationBarTranslucent
    >
      {stage.step === 'menu' ? (
        <View className="flex-1">
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Close menu"
            onPress={close}
            className="absolute inset-0"
          />
          <View
            accessibilityViewIsModal
            className="absolute w-[216px] rounded-card border border-border bg-surface p-2"
            style={[shadows.menu, getMenuPosition(stage.anchor, window, MENU_HEIGHT, insets.bottom)]}
          >
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Delete diagnosis"
              onPress={askDelete}
              className="h-12 flex-row items-center gap-2 rounded-lg px-4"
              style={({ pressed }) => (pressed ? { backgroundColor: colors.errorSoft } : undefined)}
            >
              <Ionicons name="trash-outline" size={20} color={colors.errorStrong} />
              <Text className="font-manrope-bold text-card-title text-error-strong">Delete diagnosis</Text>
            </Pressable>
          </View>
        </View>
      ) : stage.step === 'confirm' ? (
        <View className="flex-1 bg-heading/50">
          <ScrollView contentContainerClassName="grow items-center justify-center px-6 py-8">
            <View
              accessibilityViewIsModal
              className="w-full max-w-[420px] gap-4 rounded-hero bg-surface p-6"
              style={shadows.menu}
            >
              <View className="h-12 w-12 items-center justify-center rounded-pill bg-error-soft">
                <Ionicons name="trash-outline" size={22} color={colors.errorStrong} />
              </View>
              <Text accessibilityRole="header" className="font-manrope-bold text-hero-title text-primary">
                Delete this diagnosis?
              </Text>
              <Text className="font-manrope-medium text-body text-secondary">
                Its messages will be deleted. Your appliance and its other diagnoses will stay. This cannot be undone.
              </Text>
              {replying ? (
                <View
                  accessibilityLiveRegion="polite"
                  className="flex-row items-center gap-2 rounded-card bg-brand-soft px-4 py-2"
                >
                  <Ionicons name="information-circle-outline" size={20} color={colors.brand} />
                  <Text className="min-w-0 flex-1 font-manrope-semibold text-body-sm text-primary">
                    Fix-It is still replying. That reply will be discarded.
                  </Text>
                </View>
              ) : null}
              {error ? (
                <Text accessibilityLiveRegion="polite" className="font-manrope-semibold text-body-sm text-error-strong">
                  {error}
                </Text>
              ) : null}
              <View className="gap-2">
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={error ? 'Try deleting again' : 'Delete diagnosis'}
                  accessibilityState={{ disabled: deleting, busy: deleting }}
                  disabled={deleting}
                  onPress={() => void confirm()}
                  className={`h-[52px] flex-row items-center justify-center gap-2 rounded-pill bg-error-strong ${
                    deleting ? 'opacity-60' : ''
                  }`}
                >
                  {deleting ? <ActivityIndicator size="small" color={colors.white} /> : null}
                  <Text className="font-manrope-bold text-card-title text-on-brand">
                    {deleting ? 'Deleting…' : error ? 'Try again' : 'Delete'}
                  </Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Cancel"
                  accessibilityState={{ disabled: deleting }}
                  disabled={deleting}
                  onPress={close}
                  className={`h-[52px] items-center justify-center rounded-pill border border-line-strong ${
                    deleting ? 'opacity-40' : ''
                  }`}
                >
                  <Text className="font-manrope-bold text-card-title text-primary">Cancel</Text>
                </Pressable>
              </View>
            </View>
          </ScrollView>
        </View>
      ) : null}
    </Modal>
  );
}
