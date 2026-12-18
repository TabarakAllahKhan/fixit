import { memo, type PropsWithChildren } from 'react';
import { Pressable, Text, View, type ViewStyle } from 'react-native';
import { Image } from 'expo-image';
import { openBrowserAsync } from 'expo-web-browser';
import { AppIconImage } from '@/components/auth/AppIconImage';
import { AuthIcon } from '@/components/auth/AuthIcon';
import { PhotoReadCard } from '@/components/diagnosis/PhotoReadCard';
import { LottieIcon } from '@/components/profile/LottieIcon';
import { UserAvatar } from '@/components/profile/UserAvatar';
import { authColors } from '@/constants/theme';
import { assistantDetails, compatibilityLabel, outcomeLabel } from '@/lib/diagnosis-chat';
import { parseIntakeMessage, photoReadView, photoThumbnailUri } from '@/lib/diagnosis-chat-actions';
import type { PartCandidate } from '@/types/diagnosis';
import type { DiagnosisMessage } from '@/types/home';

interface Props {
  message: DiagnosisMessage;
  /** Relative time shown in the sender row. */
  timestamp: string;
  /** Follows a message from the same sender: no sender row. */
  grouped?: boolean;
  /** The conversation's first message (the intake): its first lines become the kicker. */
  intake?: boolean;
  /** The photo this answer read, from the message before it. */
  photoSourceUri?: string | null;
}

/*
 * Bubble corners are plain styles, not className: radius was reported square on
 * Android when set through className. Mockup `.b-ai` (6 18 18 18, 18 when it
 * follows a bubble) and `.b-u` (18 18 6 18).
 */
const aiTail: ViewStyle = {
  borderTopLeftRadius: 6,
  borderTopRightRadius: 18,
  borderBottomRightRadius: 18,
  borderBottomLeftRadius: 18,
};
const aiFollow: ViewStyle = { borderRadius: 18 };
const userTail: ViewStyle = {
  borderTopLeftRadius: 18,
  borderTopRightRadius: 18,
  borderBottomRightRadius: 6,
  borderBottomLeftRadius: 18,
};

/**
 * One persisted conversation message (mockup `chat-combined.html`): a sender row
 * above bubbles. An answer splits into stacked bubbles for its text, safe checks
 * and replacement parts; a photo answer adds the read card; safety responses are
 * flagged. The action row and quick replies are added by the screen, under the
 * latest answer only.
 */
export const ChatMessage = memo(function ChatMessage({
  message,
  timestamp,
  grouped = false,
  intake = false,
  photoSourceUri = null,
}: Props) {
  if (message.role === 'USER') {
    const photo = photoThumbnailUri(message);
    const parts = intake ? parseIntakeMessage(message.content) : null;
    return (
      <View className="items-end gap-[6px]">
        {grouped ? null : (
          <View className="flex-row items-center gap-[8px]">
            <Text className="font-manrope-semibold text-[11px] leading-[15px] text-auth-text-muted">{timestamp}</Text>
            <Text className="font-manrope-bold text-[12px] leading-[16px] text-auth-text">You</Text>
            <UserAvatar variant="chat" />
          </View>
        )}
        {photo ? (
          <View
            accessibilityLabel="You sent a photo of the model sticker"
            className="w-[208px] overflow-hidden bg-auth-brand p-[4px]"
            style={userTail}
          >
            <Image
              source={{ uri: photo }}
              contentFit="cover"
              accessibilityIgnoresInvertColors
              style={{
                width: 200,
                height: 128,
                borderTopLeftRadius: 14,
                borderTopRightRadius: 14,
                borderBottomRightRadius: 4,
                borderBottomLeftRadius: 14,
              }}
            />
            <View className="absolute left-[12px] top-[12px] h-[24px] flex-row items-center gap-[4px] rounded-[8px] bg-chat-photo-chip pl-[4px] pr-[8px]">
              <LottieIcon name="sparkle" size={18} />
              <Text className="font-manrope-bold text-[10.5px] leading-[14px] text-on-brand">Read by Fix-It</Text>
            </View>
            <Text className="px-[10px] pb-[6px] pt-[8px] font-manrope-medium text-[13px] leading-[18px] text-on-brand">
              {message.content}
            </Text>
          </View>
        ) : (
          <View
            className="max-w-[260px] bg-auth-brand px-[14px] py-[12px]"
            style={userTail}
            accessibilityLabel={`You: ${message.content}`}
          >
            {parts ? (
              <Text className="mb-[2px] font-manrope-bold text-[11px] leading-[15px] text-on-brand opacity-[0.85]">
                {parts.kicker}
              </Text>
            ) : null}
            <Text className="font-manrope-medium text-[13.5px] leading-[20px] text-on-brand">
              {parts ? parts.body : message.content}
            </Text>
          </View>
        )}
      </View>
    );
  }

  const details = assistantDetails(message);
  const stage = outcomeLabel(details.outcome);
  const amber = details.outcome === 'NEEDS_MODEL_NUMBER';
  const read = photoReadView(message);

  return (
    <View className="gap-[6px]">
      {grouped ? null : (
        <View className="flex-row flex-wrap items-center gap-[8px]">
          <AppIconImage size={28} radius={9} />
          <Text className="font-manrope-bold text-[12px] leading-[16px] text-auth-text">Fixit AI</Text>
          <Text className="font-manrope-semibold text-[11px] leading-[15px] text-auth-text-muted">{timestamp}</Text>
          {stage && !details.safety ? (
            <View className={`h-[20px] justify-center rounded-full px-[8px] ${amber ? 'bg-auth-warning-soft' : 'bg-auth-brand-soft'}`}>
              <Text
                className={`font-manrope-bold text-[10.5px] leading-[14px] ${amber ? 'text-auth-warning' : 'text-auth-brand-pressed'}`}
              >
                {read ? 'Reading your photo' : stage}
              </Text>
            </View>
          ) : null}
        </View>
      )}

      <View className="ml-[36px] items-start gap-[6px]">
        {read ? <PhotoReadCard read={read} photoUri={photoSourceUri} /> : null}

        <Bubble style={aiTail}>
          {details.safety ? (
            <View
              accessibilityRole="alert"
              className="mb-[8px] h-[24px] flex-row items-center gap-[5px] self-start rounded-full bg-auth-warning-soft pl-[6px] pr-[10px]"
            >
              <AuthIcon name="alert" size={16} color={authColors.textPrimary} />
              <Text className="font-manrope-bold text-[11px] leading-[15px] text-auth-text">Safety first</Text>
            </View>
          ) : null}
          <Text className="font-manrope-medium text-[13.5px] leading-[20px] text-auth-text">{message.content}</Text>
        </Bubble>

        {details.troubleshootingSteps.length > 0 ? (
          <Bubble style={aiFollow} fill>
            <Text className="mb-[8px] font-manrope-bold text-[13px] leading-[18px] text-auth-text">
              Things you can safely check
            </Text>
            <View className="gap-[8px]">
              {details.troubleshootingSteps.map((step, index) => (
                <View key={`${index}-${step}`} className="flex-row items-start gap-[10px]">
                  <View className="h-[22px] w-[22px] items-center justify-center rounded-full bg-auth-brand-soft">
                    <Text className="font-manrope-bold text-[11px] leading-[14px] text-auth-brand">{index + 1}</Text>
                  </View>
                  <Text className="min-w-0 flex-1 font-manrope-medium text-[13.5px] leading-[20px] text-auth-text">
                    {step}
                  </Text>
                </View>
              ))}
            </View>
          </Bubble>
        ) : null}

        {details.parts ? (
          <Bubble style={aiFollow} fill>
            <Text className="mb-[8px] font-manrope-bold text-[13px] leading-[18px] text-auth-text">
              {details.parts.length === 1 ? 'Possible replacement part' : 'Possible replacement parts'}
            </Text>
            <View className="gap-[12px]">
              {details.parts.map((part, index) => (
                <Part key={`${index}-${part.partName}`} part={part} />
              ))}
              {details.partsNote ? (
                <Text className="font-manrope-medium text-[12.5px] leading-[18px] text-auth-text-secondary">
                  {details.partsNote}
                </Text>
              ) : null}
            </View>
          </Bubble>
        ) : null}
      </View>
    </View>
  );
});

function Bubble({ style, fill, children }: PropsWithChildren<{ style: ViewStyle; fill?: boolean }>) {
  return (
    <View
      className={`min-w-0 max-w-[272px] shrink border border-auth-border bg-auth-surface px-[14px] py-[12px] ${fill ? 'w-full' : ''}`}
      style={style}
    >
      {children}
    </View>
  );
}

function Part({ part }: { part: PartCandidate }) {
  const origin = [part.partNumber ? `Part no. ${part.partNumber}` : '', part.sourceName].filter(Boolean).join(' · ');
  const { url } = part;

  return (
    <View className="gap-[8px]">
      <Text className="font-manrope-bold text-[13.5px] leading-[20px] text-auth-text">{part.partName}</Text>
      {origin ? (
        <Text className="font-manrope-medium text-[12px] leading-[16px] text-auth-text-secondary">{origin}</Text>
      ) : null}
      <View
        className={`h-[20px] justify-center self-start rounded-full px-[8px] ${
          part.compatibility === 'VERIFIED' ? 'bg-auth-brand-soft' : 'bg-auth-warning-soft'
        }`}
      >
        <Text className="font-manrope-bold text-[10.5px] leading-[14px] text-auth-text">
          {compatibilityLabel(part.compatibility)}
        </Text>
      </View>
      {part.reason ? (
        <Text className="font-manrope-medium text-[12.5px] leading-[18px] text-auth-text-secondary">{part.reason}</Text>
      ) : null}
      {url ? (
        <Pressable
          accessibilityRole="link"
          accessibilityLabel={`View source for ${part.partName}`}
          onPress={() => void openBrowserAsync(url).catch(() => undefined)}
          className="h-[44px] items-center justify-center rounded-[14px] border-[1.5px] border-chat-field-border"
          style={({ pressed }) => (pressed ? { opacity: 0.7 } : undefined)}
        >
          <Text className="font-manrope-bold text-[13px] leading-[18px] text-auth-brand">View source</Text>
        </Pressable>
      ) : null}
    </View>
  );
}
