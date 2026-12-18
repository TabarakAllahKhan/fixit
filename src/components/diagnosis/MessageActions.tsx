import { Pressable, Text, View } from 'react-native';
import { ChatIcon } from '@/components/diagnosis/ChatIcon';
import { authColors } from '@/constants/theme';

interface Props {
  /** This answer was reported from this device (mockup `.flagged`). */
  reported: boolean;
  /** The Mark done card is open (mockup `.finish.pressed`). */
  markDoneOpen: boolean;
  disabled?: boolean;
  onReport: () => void;
  onCopy: () => void;
  onMarkDone: () => void;
}

/**
 * Mockup `.msg-actions`: Report · Copy · Mark done under the latest answer. The
 * screen shows it only under the newest message and only while the chat is open,
 * so it goes away as soon as the conversation continues.
 */
export function MessageActions({ reported, markDoneOpen, disabled = false, onReport, onCopy, onMarkDone }: Props) {
  return (
    <View className="ml-[36px] flex-row items-center gap-[4px]">
      <Pressable
        hitSlop={4}
        accessibilityRole="button"
        accessibilityLabel={reported ? 'Answer reported' : 'Report this answer'}
        accessibilityState={{ disabled: disabled || reported }}
        disabled={disabled || reported}
        onPress={onReport}
        className={`h-[36px] min-w-[36px] flex-row items-center justify-center gap-[5px] rounded-[12px] px-[10px] ${
          reported ? 'bg-auth-error-soft' : ''
        }`}
        style={({ pressed }) => (pressed ? { opacity: 0.6 } : undefined)}
      >
        <ChatIcon name="flag" size={18} color={reported ? authColors.error : authColors.textMuted} />
        {reported ? <Text className="font-manrope-bold text-[12px] leading-[16px] text-auth-error">Reported</Text> : null}
      </Pressable>
      <Pressable
        hitSlop={4}
        accessibilityRole="button"
        accessibilityLabel="Copy answer"
        onPress={onCopy}
        className="h-[36px] min-w-[36px] items-center justify-center rounded-[12px] px-[10px]"
        style={({ pressed }) => (pressed ? { opacity: 0.6 } : undefined)}
      >
        <ChatIcon name="copy" size={18} color={authColors.textMuted} />
      </Pressable>
      <View className="flex-1" />
      <Pressable
        hitSlop={4}
        accessibilityRole="button"
        accessibilityLabel="Mark done"
        accessibilityState={{ disabled, expanded: markDoneOpen }}
        disabled={disabled}
        onPress={onMarkDone}
        className={`h-[36px] flex-row items-center justify-center gap-[5px] rounded-[12px] px-[12px] ${
          markDoneOpen ? 'bg-auth-success' : 'bg-auth-success-soft'
        } ${disabled ? 'opacity-50' : ''}`}
        style={({ pressed }) => (pressed ? { opacity: 0.8 } : undefined)}
      >
        <ChatIcon name="finish" size={16} color={markDoneOpen ? authColors.onBrand : authColors.success} />
        <Text
          className={`font-manrope-bold text-[12px] leading-[16px] ${markDoneOpen ? 'text-on-brand' : 'text-auth-success'}`}
        >
          Mark done
        </Text>
      </Pressable>
    </View>
  );
}
