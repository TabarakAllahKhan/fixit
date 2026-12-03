import { memo, type PropsWithChildren } from 'react';
import { Pressable, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { openBrowserAsync } from 'expo-web-browser';
import { FixitAvatar } from '@/components/diagnosis/FixitAvatar';
import { UserAvatar } from '@/components/profile/UserAvatar';
import { colors, radius, spacing } from '@/constants/theme';
import { assistantDetails, compatibilityLabel, outcomeLabel } from '@/lib/diagnosis-chat';
import type { PartCandidate } from '@/types/diagnosis';
import type { DiagnosisMessage } from '@/types/home';

interface Props {
  message: DiagnosisMessage;
  /** Relative time shown in the sender row. */
  timestamp: string;
  /** Follows a message from the same sender: no sender row. */
  grouped?: boolean;
}

/**
 * One persisted conversation message (Penpot "Diagnosis Chat"): the sender row
 * sits above the bubbles. A single assistant answer splits into stacked bubbles
 * for its text, safe checks and replacement parts; safety responses are flagged.
 */
export const ChatMessage = memo(function ChatMessage({ message, timestamp, grouped = false }: Props) {
  if (message.role === 'USER') {
    return (
      <View className="items-end gap-2">
        {grouped ? null : (
          <View className="flex-row items-center gap-2">
            <Text className="font-manrope-medium text-tab-label text-secondary">{timestamp}</Text>
            <Text className="font-manrope-bold text-caption text-primary">You</Text>
            <UserAvatar variant="chat" />
          </View>
        )}
        <View className="w-full items-end px-9">
          <View
            className="bg-brand"
            style={[bubbleShape, { maxWidth: '82%' }]}
            accessibilityLabel={`You: ${message.content}`}
          >
            <Text className="font-manrope-medium text-chat text-on-brand">{message.content}</Text>
          </View>
        </View>
      </View>
    );
  }

  const details = assistantDetails(message);
  const stage = outcomeLabel(details.outcome);

  return (
    <View className="gap-2">
      {grouped ? null : (
        <View className="flex-row flex-wrap items-center gap-2">
          <FixitAvatar />
          <Text className="font-manrope-bold text-caption text-primary">Fixit AI</Text>
          <Text className="font-manrope-medium text-tab-label text-secondary">{timestamp}</Text>
          {stage && !details.safety ? (
            <View className="rounded-pill bg-brand-soft px-2 py-0.5">
              <Text className="font-manrope-semibold text-tab-label text-brand">{stage}</Text>
            </View>
          ) : null}
        </View>
      )}

      <View className="gap-1.5 pl-9">
        <Bubble>
          {details.safety ? (
            <View
              accessibilityRole="alert"
              className="flex-row items-center gap-1.5 self-start rounded-pill bg-warning-soft py-1 pl-2 pr-3"
            >
              <Ionicons name="warning-outline" size={16} color={colors.textPrimary} />
              <Text className="font-manrope-bold text-caption text-primary">Safety first</Text>
            </View>
          ) : null}
          <Text className="font-manrope-medium text-chat text-primary">{message.content}</Text>
        </Bubble>

        {details.troubleshootingSteps.length > 0 ? (
          <Bubble>
            <Text className="font-manrope-bold text-body-sm text-primary">Things you can safely check</Text>
            {details.troubleshootingSteps.map((step, index) => (
              <View key={`${index}-${step}`} className="flex-row gap-3">
                <View className="h-6 w-6 items-center justify-center rounded-pill bg-brand-soft">
                  <Text className="font-manrope-bold text-caption text-brand">{index + 1}</Text>
                </View>
                <Text className="min-w-0 flex-1 font-manrope-medium text-body text-primary">{step}</Text>
              </View>
            ))}
          </Bubble>
        ) : null}

        {details.parts ? (
          <Bubble>
            <Text className="font-manrope-bold text-body-sm text-primary">
              {details.parts.length === 1 ? 'Possible replacement part' : 'Possible replacement parts'}
            </Text>
            {details.parts.map((part, index) => (
              <Part key={`${index}-${part.partName}`} part={part} />
            ))}
            {details.partsNote ? (
              <Text className="font-manrope-medium text-body-sm text-secondary">{details.partsNote}</Text>
            ) : null}
          </Bubble>
        ) : null}
      </View>
    </View>
  );
});

/**
 * Radius and padding are plain styles: they were reported square on an Android
 * device when set through className.
 */
const bubbleShape = {
  borderRadius: radius.bubble,
  paddingHorizontal: spacing.lg,
  paddingVertical: spacing.md,
} as const;

function Bubble({ children }: PropsWithChildren) {
  return (
    <View className="gap-3 border border-border bg-surface" style={[bubbleShape, { width: '82%' }]}>
      {children}
    </View>
  );
}

function Part({ part }: { part: PartCandidate }) {
  const origin = [part.partNumber ? `Part no. ${part.partNumber}` : '', part.sourceName].filter(Boolean).join(' · ');
  const { url } = part;

  return (
    <View className="gap-2">
      <Text className="font-manrope-bold text-chat text-primary">{part.partName}</Text>
      {origin ? <Text className="font-manrope-medium text-caption text-secondary">{origin}</Text> : null}
      <View
        className={`self-start rounded-pill px-2 py-0.5 ${
          part.compatibility === 'VERIFIED' ? 'bg-brand-soft' : 'bg-warning-soft'
        }`}
      >
        <Text className="font-manrope-bold text-tab-label text-primary">{compatibilityLabel(part.compatibility)}</Text>
      </View>
      {part.reason ? <Text className="font-manrope-medium text-body-sm text-secondary">{part.reason}</Text> : null}
      {url ? (
        <Pressable
          accessibilityRole="link"
          accessibilityLabel={`View source for ${part.partName}`}
          onPress={() => void openBrowserAsync(url).catch(() => undefined)}
          className="h-11 flex-row items-center justify-center gap-2 rounded-pill border border-border-input"
          style={({ pressed }) => (pressed ? { opacity: 0.7 } : undefined)}
        >
          <Text className="font-manrope-bold text-body text-brand">View source</Text>
          <Ionicons name="open-outline" size={18} color={colors.brand} />
        </Pressable>
      ) : null}
    </View>
  );
}
