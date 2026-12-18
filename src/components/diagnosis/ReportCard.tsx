import { useState } from 'react';
import { ActivityIndicator, Pressable, Text, TextInput, View } from 'react-native';
import { ChatErrorNotice } from '@/components/diagnosis/ChatErrorNotice';
import { LottieIcon } from '@/components/profile/LottieIcon';
import { authColors } from '@/constants/theme';
import {
  buildReport,
  MAX_REPORT_COMMENT_LENGTH,
  REPORT_REASONS,
  reportCommentError,
  type ReportInput,
  type ReportReason,
} from '@/lib/diagnosis-report';

interface Props {
  /** True while the report is being sent. */
  sending: boolean;
  /** Why the last attempt failed, or null. */
  error: string | null;
  /** Receives exactly what the backend contract takes (see diagnosis-report.ts). */
  onSubmit: (report: ReportInput) => void;
  onCancel: () => void;
}

/**
 * Inline report card under the latest answer (mockup `.report-inline`).
 * Report flow: the user picks one of four reasons. The first three submit as
 * they are; Other shows an optional text box, and an empty one still submits.
 */
export function ReportCard({ sending, error, onSubmit, onCancel }: Props) {
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [comment, setComment] = useState('');
  const commentError = reason === 'OTHER' ? reportCommentError(comment) : null;
  const canSubmit = reason !== null && !commentError && !sending;

  return (
    <View
      accessibilityLabel="Report this answer"
      className="ml-[36px] w-[272px] rounded-[18px] border-[1.5px] border-chat-report-border bg-auth-surface px-[14px] py-[12px]"
    >
      <View className="flex-row items-center gap-[6px]">
        <View className="-my-[4px] -ml-[6px] -mr-[4px]">
          <LottieIcon name="chatFlag" size={26} />
        </View>
        <Text accessibilityRole="header" className="min-w-0 flex-1 font-manrope-bold text-[13px] leading-[18px] text-auth-error">
          What was wrong with this answer?
        </Text>
      </View>

      <View className="mt-[10px] flex-row flex-wrap gap-[6px]">
        {REPORT_REASONS.map((item) => {
          const on = reason === item.key;
          return (
            <Pressable
              key={item.key}
              accessibilityRole="radio"
              accessibilityLabel={item.label}
              accessibilityState={{ selected: on, disabled: sending }}
              disabled={sending}
              onPress={() => setReason(item.key)}
              hitSlop={4}
              className={`min-h-[36px] justify-center rounded-[12px] border-[1.5px] px-[12px] ${
                on ? 'border-auth-error bg-auth-error-soft' : 'border-auth-border bg-auth-surface'
              }`}
              style={({ pressed }) => (pressed ? { opacity: 0.7 } : undefined)}
            >
              <Text
                className={`font-manrope-bold text-[12.5px] leading-[17px] ${
                  on ? 'text-auth-error' : 'text-auth-text-secondary'
                }`}
              >
                {item.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {reason === 'OTHER' ? (
        <View className="mt-[10px] gap-[4px]">
          <TextInput
            accessibilityLabel="Explain what was wrong (optional)"
            value={comment}
            onChangeText={setComment}
            editable={!sending}
            multiline
            maxLength={MAX_REPORT_COMMENT_LENGTH + 50}
            placeholder="Tell us what went wrong (optional)"
            placeholderTextColor={authColors.textMuted}
            selectionColor={authColors.brand}
            textAlignVertical="top"
            className={`max-h-[96px] min-h-[52px] rounded-[14px] border-[1.5px] px-[12px] py-[10px] font-manrope-medium text-[13px] leading-[18px] text-auth-text ${
              commentError ? 'border-auth-error' : 'border-auth-border'
            }`}
          />
          {commentError ? (
            <Text className="font-manrope-semibold text-[12px] leading-[16px] text-auth-error">{commentError}</Text>
          ) : null}
        </View>
      ) : null}

      {error ? (
        <View className="mt-[10px]">
          <ChatErrorNotice message={error} />
        </View>
      ) : null}

      <View className="mt-[10px] flex-row gap-[8px]">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Submit report"
          accessibilityState={{ disabled: !canSubmit, busy: sending }}
          disabled={!canSubmit}
          onPress={() => reason && onSubmit(buildReport(reason, comment))}
          className={`min-h-[44px] flex-row items-center justify-center gap-[8px] rounded-[12px] bg-auth-error px-[14px] ${
            canSubmit || sending ? '' : 'opacity-40'
          }`}
          style={({ pressed }) => (pressed && canSubmit ? { opacity: 0.85 } : undefined)}
        >
          {sending ? <ActivityIndicator size="small" color={authColors.onBrand} /> : null}
          <Text className="font-manrope-bold text-[13px] leading-[18px] text-on-brand">
            {sending ? 'Sending…' : 'Submit report'}
          </Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Cancel report"
          accessibilityState={{ disabled: sending }}
          disabled={sending}
          onPress={onCancel}
          className="min-h-[44px] items-center justify-center rounded-[12px] border-[1.5px] border-chat-field-border bg-auth-surface px-[14px]"
          style={({ pressed }) => (pressed ? { opacity: 0.7 } : undefined)}
        >
          <Text className="font-manrope-bold text-[13px] leading-[18px] text-auth-brand">Cancel</Text>
        </Pressable>
      </View>
    </View>
  );
}
