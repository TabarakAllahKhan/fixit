import { Pressable, Text, View } from 'react-native';
import { ChatIcon, type ChatIconName } from '@/components/diagnosis/ChatIcon';
import { LottieIcon } from '@/components/profile/LottieIcon';
import { authColors } from '@/constants/theme';

export interface QuickReply {
  key: string;
  label: string;
  /** The filled brand button (mockup `.solid`). */
  solid?: boolean;
  /** The picture-frame Lottie of "Add sticker photo". */
  attach?: boolean;
  icon?: ChatIconName;
  disabled?: boolean;
  onPress: () => void;
}

/** Mockup `.qr`: answer shortcuts under the latest answer. */
export function QuickReplies({ replies }: { replies: readonly QuickReply[] }) {
  return (
    <View className="ml-[36px] flex-row flex-wrap gap-[8px]">
      {replies.map((reply) => (
        <Pressable
          key={reply.key}
          accessibilityRole="button"
          accessibilityLabel={reply.label}
          accessibilityState={{ disabled: reply.disabled }}
          disabled={reply.disabled}
          onPress={reply.onPress}
          className={`min-h-[44px] flex-row items-center gap-[6px] rounded-[14px] border-[1.5px] px-[14px] ${
            reply.solid ? 'border-auth-brand bg-auth-brand' : 'border-chat-soft-border bg-auth-surface'
          } ${reply.disabled ? 'opacity-50' : ''}`}
          style={({ pressed }) => (pressed ? { opacity: 0.8 } : undefined)}
        >
          {reply.attach ? (
            <View className="-ml-[6px]">
              <LottieIcon name="chatAttach" size={26} />
            </View>
          ) : reply.icon ? (
            <ChatIcon name={reply.icon} size={16} color={reply.solid ? authColors.onBrand : authColors.brandPressed} />
          ) : null}
          <Text
            className={`font-manrope-bold text-[13px] leading-[18px] ${
              reply.solid ? 'text-on-brand' : 'text-auth-brand-pressed'
            }`}
          >
            {reply.label}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}
