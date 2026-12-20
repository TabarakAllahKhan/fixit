import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { ChatErrorNotice } from '@/components/diagnosis/ChatErrorNotice';
import { LottieIcon } from '@/components/profile/LottieIcon';
import { authColors, homeBlueShadows } from '@/constants/theme';
import type { ConfirmationCard } from '@/lib/diagnosis-completion';

/** `ask` is Mark done opened by the user; the rest come from the fix confirmation. */
export type MarkDoneMode = ConfirmationCard | 'ask';

const TITLE: Record<MarkDoneMode, string> = {
  ask: 'Is the problem fixed?',
  offer: 'Is the problem fixed?',
  busy: 'Is the problem fixed?',
  auto: 'Marking this diagnosis as fixed',
  failed: 'Not marked as fixed yet',
  refused: 'That confirmation has expired',
};

const ASK_BODY = 'Marking it done closes this chat.';

interface Props {
  mode: MarkDoneMode;
  needsPart: boolean;
  /** False for a technician-required chat: only the backend could clear that, so no "fixed" button. */
  canClaimFixed: boolean;
  /** A "Not fixed, close" request is running. */
  closing: boolean;
  closeError: string | null;
  /** "Yes, it's fixed" and "Try again". */
  onConfirm: () => void;
  /** "Not fixed, close". */
  onClose: () => void;
  /** "Keep chatting": hides the card only. */
  onKeepChatting: () => void;
}

/**
 * Mark done card under the latest answer (mockup `.confirm-in`). "Yes, it's
 * fixed" goes through the backend's fix confirmation, so only the backend can
 * mark a diagnosis FIXED; "Not fixed, close" asks the backend to close it as
 * unresolved; "Keep chatting" only hides the card.
 */
export function FixConfirmationCard({
  mode,
  needsPart,
  canClaimFixed,
  closing,
  closeError,
  onConfirm,
  onClose,
  onKeepChatting,
}: Props) {
  const asking = mode === 'ask' || mode === 'offer' || mode === 'busy';
  const busy = mode === 'busy' || closing;
  const failed = mode === 'failed';
  const title = canClaimFixed || !asking ? TITLE[mode] : 'Close this diagnosis?';
  const body = asking
    ? needsPart && canClaimFixed
      ? `${ASK_BODY} The part will no longer show as needed.`
      : ASK_BODY
    : failed
      ? 'Your diagnosis is still in progress. Check your connection and try again.'
      : mode === 'refused'
        ? 'Your diagnosis is still open. If the problem is solved, tell Fix-It again.'
        : null;

  return (
    <View
      accessibilityLiveRegion="polite"
      className={`ml-[36px] w-[272px] rounded-[18px] border-[1.5px] px-[14px] py-[12px] ${
        failed ? 'border-auth-error bg-auth-error-wash' : 'border-chat-done-border bg-auth-surface'
      }`}
      style={homeBlueShadows.card}
    >
      <View className="flex-row items-center gap-[6px]">
        {failed ? null : (
          <View className="-my-[6px] -ml-[6px] -mr-[4px]">
            <LottieIcon name="chatCheck" size={30} loop={false} />
          </View>
        )}
        <Text
          accessibilityRole="header"
          className={`min-w-0 flex-1 font-manrope-bold text-[14px] leading-[20px] ${failed ? 'text-auth-error' : 'text-auth-text'}`}
        >
          {title}
        </Text>
      </View>
      {body ? (
        <Text className="mt-[4px] font-manrope-medium text-[12.5px] leading-[18px] text-auth-text-muted">{body}</Text>
      ) : null}

      {mode === 'auto' ? (
        <View className="mt-[10px] min-h-[24px] flex-row items-center gap-[8px]">
          <ActivityIndicator size="small" color={authColors.brand} />
          <Text className="font-manrope-medium text-[12.5px] leading-[18px] text-auth-text">Saving…</Text>
        </View>
      ) : null}

      {closeError ? (
        <View className="mt-[10px]">
          <ChatErrorNotice message={closeError} />
        </View>
      ) : null}

      {asking ? (
        <>
          <View className="mt-[10px] flex-row gap-[8px]">
            {canClaimFixed ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Yes, it's fixed"
                accessibilityState={{ disabled: busy, busy: mode === 'busy' }}
                disabled={busy}
                onPress={onConfirm}
                className={`min-h-[44px] flex-1 flex-row items-center justify-center gap-[6px] rounded-[12px] bg-auth-success px-[10px] ${
                  busy && mode !== 'busy' ? 'opacity-50' : ''
                }`}
                style={({ pressed }) => (pressed ? { opacity: 0.85 } : undefined)}
              >
                {mode === 'busy' ? <ActivityIndicator size="small" color={authColors.onBrand} /> : null}
                <Text className="shrink text-center font-manrope-bold text-[13px] leading-[18px] text-on-brand">
                  {mode === 'busy' ? 'Confirming…' : "Yes, it's fixed"}
                </Text>
              </Pressable>
            ) : null}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={canClaimFixed ? 'Not fixed, close' : 'Close diagnosis'}
              accessibilityState={{ disabled: busy, busy: closing }}
              disabled={busy}
              onPress={onClose}
              className={`min-h-[44px] flex-1 flex-row items-center justify-center gap-[6px] rounded-[12px] border-[1.5px] py-[8px] border-chat-field-border bg-auth-surface px-[10px] ${
                busy && !closing ? 'opacity-50' : ''
              }`}
              style={({ pressed }) => (pressed ? { opacity: 0.7 } : undefined)}
            >
              {closing ? <ActivityIndicator size="small" color={authColors.brand} /> : null}
              <Text className="shrink text-center font-manrope-bold text-[13px] leading-[18px] text-auth-brand">
                {closing ? 'Closing…' : canClaimFixed ? 'Not fixed, close' : 'Close diagnosis'}
              </Text>
            </Pressable>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Keep chatting"
            disabled={busy}
            onPress={onKeepChatting}
            className="mt-[4px] min-h-[44px] items-center justify-center"
            style={({ pressed }) => (pressed ? { opacity: 0.7 } : undefined)}
          >
            <Text className="font-manrope-bold text-[13px] leading-[18px] text-auth-brand">Keep chatting</Text>
          </Pressable>
        </>
      ) : null}

      {failed ? (
        <View className="mt-[10px] flex-row gap-[8px]">
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Try again"
            onPress={onConfirm}
            className="min-h-[44px] flex-1 items-center justify-center rounded-[12px] bg-auth-brand px-[10px]"
            style={({ pressed }) => (pressed ? { opacity: 0.85 } : undefined)}
          >
            <Text className="font-manrope-bold text-[13px] leading-[18px] text-on-brand">Try again</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Keep chatting"
            onPress={onKeepChatting}
            className="min-h-[44px] flex-1 items-center justify-center rounded-[12px] border-[1.5px] border-chat-field-border bg-auth-surface px-[10px]"
            style={({ pressed }) => (pressed ? { opacity: 0.7 } : undefined)}
          >
            <Text className="font-manrope-bold text-[13px] leading-[18px] text-auth-brand">Keep chatting</Text>
          </Pressable>
        </View>
      ) : null}
      {mode === 'refused' ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Keep chatting"
          onPress={onKeepChatting}
          className="mt-[4px] min-h-[44px] items-center justify-center"
        >
          <Text className="font-manrope-bold text-[13px] leading-[18px] text-auth-brand">Keep chatting</Text>
        </Pressable>
      ) : null}
    </View>
  );
}
