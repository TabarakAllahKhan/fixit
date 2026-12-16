import { ActivityIndicator, Modal, Pressable, ScrollView, Text, View } from 'react-native';
import { LottieIcon } from '@/components/profile/LottieIcon';
import { authColors, detailsShadows } from '@/constants/theme';
import type { DeleteDiagnosisController } from '@/hooks/useDeleteDiagnosis';

/**
 * "Delete this diagnosis?" from the approved `diagnoses-combined.html`. Cancel and
 * Android Back close it (not while deleting); the backdrop does not.
 */
export function DeleteDiagnosisDialog({ controller }: { controller: DeleteDiagnosisController }) {
  const { stage, deleting, error, close, confirm } = controller;

  return (
    <Modal visible={stage.step === 'confirm'} transparent animationType="fade" onRequestClose={close} statusBarTranslucent navigationBarTranslucent>
      <View className="flex-1 items-center justify-center bg-details-scrim px-[24px]">
        <View accessibilityViewIsModal className="max-h-[90%] w-full max-w-[420px] rounded-[28px] bg-auth-surface" style={detailsShadows.dialog}>
          <ScrollView bounces={false} contentContainerClassName="p-[22px]" showsVerticalScrollIndicator={false}>
            <View className="h-[56px] w-[56px] items-center justify-center rounded-full bg-auth-error-soft">
              <LottieIcon name="trash" size={48} />
            </View>
            <Text accessibilityRole="header" className="mt-[14px] font-manrope-bold text-[21px] leading-[29px] tracking-[-0.21px] text-auth-text">
              Delete this diagnosis?
            </Text>
            <Text className="mt-[6px] font-manrope-medium text-[14px] leading-[21px] text-auth-text-secondary">
              Its messages will be deleted. Your appliance and its other diagnoses will stay. This cannot be undone.
            </Text>
            {error ? (
              <Text accessibilityLiveRegion="polite" className="mt-[8px] font-manrope-semibold text-[13px] leading-[18px] text-auth-error">
                {error}
              </Text>
            ) : null}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={error ? 'Try deleting again' : 'Delete diagnosis'}
              accessibilityState={{ disabled: deleting, busy: deleting }}
              disabled={deleting}
              onPress={() => void confirm()}
              className={`mt-[18px] h-[52px] flex-row items-center justify-center gap-[8px] rounded-full bg-auth-error ${deleting ? 'opacity-60' : ''}`}
            >
              {deleting ? <ActivityIndicator size="small" color={authColors.onBrand} /> : null}
              <Text className="font-manrope-bold text-[15px] leading-[20px] text-on-brand">
                {deleting ? 'Deleting…' : error ? 'Try again' : 'Delete'}
              </Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Cancel"
              accessibilityState={{ disabled: deleting }}
              disabled={deleting}
              onPress={close}
              className={`mt-[10px] h-[52px] items-center justify-center rounded-full border-[1.5px] border-details-outline ${deleting ? 'opacity-40' : ''}`}
            >
              <Text className="font-manrope-bold text-[15px] leading-[20px] text-auth-text">Cancel</Text>
            </Pressable>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}
