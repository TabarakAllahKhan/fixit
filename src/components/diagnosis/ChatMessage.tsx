import { memo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { UserAvatar } from '@/components/profile/UserAvatar';
import { colors, fontFamily, spacing } from '@/constants/theme';
import { assistantDetails, outcomeLabel } from '@/lib/diagnosis-chat';
import type { DiagnosisMessage } from '@/types/home';

/**
 * One persisted conversation message. The user's messages sit on the right in
 * the brand colour; the assistant's answers read like a technician's notes,
 * with any suggested checks as a numbered list and safety responses flagged.
 */
export const ChatMessage = memo(function ChatMessage({ message }: { message: DiagnosisMessage }) {
  if (message.role === 'USER') {
    return (
      <View style={styles.userRow}>
        <View style={styles.userBubble} accessibilityLabel={`You: ${message.content}`}>
          <Text style={styles.userText}>{message.content}</Text>
        </View>
        <UserAvatar variant="chat" />
      </View>
    );
  }

  const details = assistantDetails(message);
  const stage = outcomeLabel(details.outcome);

  return (
    <View style={styles.assistant}>
      <View style={styles.assistantHeader}>
        <Ionicons name="construct-outline" size={14} color={colors.brand} />
        <Text style={styles.assistantName}>Fix-It</Text>
        {stage && !details.safety ? <Text style={styles.stage}>· {stage}</Text> : null}
      </View>

      {details.safety ? (
        <View style={styles.safety} accessibilityRole="alert">
          <Ionicons name="warning-outline" size={16} color={colors.bannerAmber} />
          <Text style={styles.safetyTitle}>Safety first</Text>
        </View>
      ) : null}

      <Text style={styles.assistantText}>{message.content}</Text>

      {details.troubleshootingSteps.length > 0 ? (
        <View style={styles.steps}>
          <Text style={styles.stepsTitle}>Things you can safely check</Text>
          {details.troubleshootingSteps.map((step, index) => (
            <View key={`${index}-${step}`} style={styles.step}>
              <Text style={styles.stepNumber}>{index + 1}</Text>
              <Text style={styles.stepText}>{step}</Text>
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
});

const styles = StyleSheet.create({
  userRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    alignItems: 'flex-end',
    gap: spacing.sm,
    paddingLeft: spacing.xxxl,
  },
  userBubble: {
    flexShrink: 1,
    borderRadius: 16,
    borderBottomRightRadius: 4,
    backgroundColor: colors.brand,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
  },
  userText: { fontFamily: fontFamily.medium, fontSize: 15, lineHeight: 22, color: colors.white },
  assistant: {
    paddingRight: spacing.lg,
    gap: spacing.sm,
  },
  assistantHeader: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  assistantName: { fontFamily: fontFamily.semiBold, fontSize: 13, lineHeight: 18, color: colors.brand },
  stage: { fontFamily: fontFamily.medium, fontSize: 13, lineHeight: 18, color: colors.secondary },
  assistantText: { fontFamily: fontFamily.regular, fontSize: 15, lineHeight: 23, color: colors.heading },
  safety: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    alignSelf: 'flex-start',
    borderRadius: 10,
    backgroundColor: colors.bannerAmberSoft,
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
  },
  safetyTitle: { fontFamily: fontFamily.semiBold, fontSize: 13, lineHeight: 18, color: colors.heading },
  steps: {
    marginTop: spacing.xs,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    padding: spacing.lg,
    gap: spacing.md,
  },
  stepsTitle: { fontFamily: fontFamily.semiBold, fontSize: 14, lineHeight: 20, color: colors.heading },
  step: { flexDirection: 'row', gap: spacing.md },
  stepNumber: {
    width: 22,
    height: 22,
    borderRadius: 11,
    overflow: 'hidden',
    textAlign: 'center',
    fontFamily: fontFamily.bold,
    fontSize: 12,
    lineHeight: 22,
    color: colors.brand,
    backgroundColor: colors.brandSoft,
  },
  stepText: { flex: 1, fontFamily: fontFamily.regular, fontSize: 14, lineHeight: 21, color: colors.heading },
});
