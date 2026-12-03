import { useRef, type ComponentRef } from 'react';
import { ActivityIndicator, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { ChatErrorNotice } from '@/components/diagnosis/ChatErrorNotice';
import { MicButton, type MicState } from '@/components/diagnosis/MicButton';
import { colors, radius, spacing } from '@/constants/theme';
import { chatMessageError, MAX_CHAT_MESSAGE_LENGTH } from '@/lib/diagnosis-chat';
import { cleanTranscript, mergeTranscript, type DictationError } from '@/lib/voice-dictation';

interface Props {
  draft: string;
  onChangeText: (value: string) => void;
  placeholder: string;
  editable: boolean;
  sendError: string | null;
  sending: boolean;
  canSend: boolean;
  onSend: () => void;
  /** Dictation in progress: from the mic tap until the final text lands. */
  dictation: 'idle' | 'starting' | 'listening' | 'stopping';
  partial: string;
  voiceError: DictationError | null;
  /** False when this device or build has no speech recognizer module. */
  voiceAvailable: boolean;
  onMicPress: () => void;
  onOpenSettings: () => void;
  paddingBottom: number;
}

/**
 * Chat composer (Penpot "Diagnosis Chat" 01, 02, 04): input, mic and Send.
 * Text is never truncated: over the limit it is kept, counted and Send is off.
 * While dictating, Send only stops listening; it never sends.
 */
export function ChatComposer({
  draft,
  onChangeText,
  placeholder,
  editable,
  sendError,
  sending,
  canSend,
  onSend,
  dictation,
  partial,
  voiceError,
  voiceAvailable,
  onMicPress,
  onOpenSettings,
  paddingBottom,
}: Props) {
  const previewRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const dictating = dictation !== 'idle';
  const preview = mergeTranscript(draft, partial);
  const length = preview.text.trim().length;
  const overLimit = preview.overLimit;
  // The merged text ends with the temporary words, which are shown muted.
  const spoken = cleanTranscript(partial);
  const typed = preview.text.slice(0, preview.text.length - spoken.length);

  const sendDisabled =
    !canSend ||
    sending ||
    dictation === 'stopping' ||
    // While listening Send stops dictation, so any visible text enables it.
    !preview.text.trim() ||
    (!dictating && overLimit);

  const micState: MicState = dictating
    ? 'listening'
    : !voiceAvailable || voiceError?.canOpenSettings
      ? 'denied'
      : 'idle';
  const frame = overLimit
    ? 'border-2 border-error-strong'
    : dictating
      ? 'border-2 border-brand'
      : 'border border-border-input';

  return (
    <View className="gap-2 border-t border-border bg-surface px-4 pt-3" style={{ paddingBottom }}>
      {overLimit ? (
        <ChatErrorNotice
          message={`${chatMessageError(preview.text)} All your words are kept: shorten the message, then send.`}
        />
      ) : sendError ? (
        <ChatErrorNotice message={sendError} />
      ) : null}
      {voiceError ? (
        <ChatErrorNotice
          message={voiceError.message}
          actionLabel={voiceError.canOpenSettings ? 'Open Settings' : undefined}
          onAction={voiceError.canOpenSettings ? onOpenSettings : undefined}
        />
      ) : null}
      {dictating ? (
        <View accessibilityLiveRegion="polite" className="min-h-6 flex-row items-center justify-center gap-2">
          <View className="h-5 flex-row items-center gap-[3px]">
            <View className="h-2 w-[3px] rounded-pill bg-brand" />
            <View className="h-3.5 w-[3px] rounded-pill bg-brand" />
            <View className="h-5 w-[3px] rounded-pill bg-brand" />
            <View className="h-3 w-[3px] rounded-pill bg-brand" />
            <View className="h-1.5 w-[3px] rounded-pill bg-brand" />
          </View>
          <Text className="font-manrope-bold text-body-sm text-brand">
            {dictation === 'stopping' ? 'Finishing…' : 'Listening… tap the mic to stop'}
          </Text>
        </View>
      ) : null}

      <View className="flex-row items-end gap-2">
        <View
          className={`min-h-11 min-w-0 flex-1 justify-center bg-background ${frame}`}
          // Plain styles so the pill shape holds on Android.
          style={{ borderRadius: radius.composer, paddingHorizontal: spacing.lg, overflow: 'hidden' }}
        >
          {dictating ? (
            <ScrollView
              ref={previewRef}
              className="max-h-24"
              contentContainerClassName="py-2.5"
              onContentSizeChange={() => previewRef.current?.scrollToEnd({ animated: false })}
            >
              <Text accessibilityLabel="Your message" className="font-manrope-medium text-body text-primary">
                {typed}
                <Text className="text-secondary">{spoken || (draft ? '' : placeholder)}</Text>
              </Text>
            </ScrollView>
          ) : (
            <TextInput
              className="max-h-24 py-2.5 font-manrope-medium text-body text-primary"
              value={draft}
              onChangeText={onChangeText}
              placeholder={placeholder}
              placeholderTextColor={colors.textSecondary}
              selectionColor={colors.brand}
              multiline
              editable={editable}
              accessibilityLabel="Your message"
            />
          )}
          {overLimit ? (
            <Text className="pb-2 text-right font-manrope-bold text-caption text-error-strong">
              {length.toLocaleString('en-US')} / {MAX_CHAT_MESSAGE_LENGTH.toLocaleString('en-US')}
            </Text>
          ) : null}
        </View>

        <MicButton state={micState} disabled={!canSend || sending || dictation === 'stopping'} onPress={onMicPress} />

        {/* Base styles come from className; `style` carries only the pressed state. */}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={sendError ? 'Retry sending message' : 'Send message'}
          accessibilityHint={dictating ? 'Stops dictation. Nothing is sent yet.' : undefined}
          accessibilityState={{ disabled: sendDisabled, busy: sending }}
          disabled={sendDisabled}
          onPress={onSend}
          className={`h-11 w-11 items-center justify-center rounded-pill bg-brand ${
            sendDisabled && !sending ? 'opacity-40' : ''
          }`}
          style={({ pressed }) => (pressed && !sendDisabled ? { backgroundColor: colors.brandPressed } : undefined)}
        >
          {sending ? (
            <ActivityIndicator size="small" color={colors.textOnBrand} />
          ) : (
            <Ionicons name={sendError ? 'refresh' : 'send-outline'} size={20} color={colors.textOnBrand} />
          )}
        </Pressable>
      </View>
    </View>
  );
}
