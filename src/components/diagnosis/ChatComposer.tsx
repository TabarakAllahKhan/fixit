import { useRef, type ComponentRef } from 'react';
import { ActivityIndicator, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { Image } from 'expo-image';
import { ChatErrorNotice } from '@/components/diagnosis/ChatErrorNotice';
import { ChatIcon, type ChatIconName } from '@/components/diagnosis/ChatIcon';
import { MicButton, type MicState } from '@/components/diagnosis/MicButton';
import { LottieIcon } from '@/components/profile/LottieIcon';
import { authColors } from '@/constants/theme';
import { chatMessageError, MAX_CHAT_MESSAGE_LENGTH } from '@/lib/diagnosis-chat';
import { cleanTranscript, mergeTranscript, type DictationError } from '@/lib/voice-dictation';

/** A photo picked for the next message (a local file; the backend keeps only a thumbnail). */
export interface ComposerPhoto {
  uri: string;
}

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
  /** The camera button's tray (mockup `.src-tabs` + `.tray`). */
  trayOpen: boolean;
  onToggleTray: () => void;
  photo: ComposerPhoto | null;
  /** Why picking a photo failed, or null. */
  photoError: string | null;
  onPickCamera: () => void;
  onPickGallery: () => void;
  onRemovePhoto: () => void;
}

/**
 * Chat composer (mockup `.comp`): camera button, field, mic and Send. Text is
 * never truncated: over the limit it is kept, counted and Send is off. While
 * dictating, Send only stops listening; it never sends. With a photo picked the
 * field is read-only (no caption, so all text keeps going through the backend's
 * hazard check) and Send uploads the photo.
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
  trayOpen,
  onToggleTray,
  photo,
  photoError,
  onPickCamera,
  onPickGallery,
  onRemovePhoto,
}: Props) {
  const previewRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const dictating = dictation !== 'idle';
  const preview = mergeTranscript(draft, partial);
  const length = preview.text.trim().length;
  const overLimit = preview.overLimit && !photo;
  // The merged text ends with the temporary words, which are shown muted.
  const spoken = cleanTranscript(partial);
  const typed = preview.text.slice(0, preview.text.length - spoken.length);

  const sendDisabled =
    !canSend ||
    sending ||
    dictation === 'stopping' ||
    (photo
      ? dictating
      : // While listening Send stops dictation, so any visible text enables it.
        !preview.text.trim() || (!dictating && overLimit));

  const micState: MicState = dictating
    ? 'listening'
    : !voiceAvailable || voiceError?.canOpenSettings
      ? 'denied'
      : 'idle';
  const frame = overLimit
    ? 'border-2 border-auth-error'
    : dictating
      ? 'border-2 border-auth-brand'
      : 'border border-chat-field-border';

  return (
    <View className="gap-[8px] border-t border-auth-border bg-auth-surface px-[12px] pt-[10px]" style={{ paddingBottom }}>
      {overLimit ? (
        <ChatErrorNotice
          message={`${chatMessageError(preview.text)} All your words are kept: shorten the message, then send.`}
        />
      ) : sendError ? (
        <ChatErrorNotice message={sendError} />
      ) : null}
      {photoError ? <ChatErrorNotice message={photoError} /> : null}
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
            <View className="h-2 w-[3px] rounded-full bg-auth-brand" />
            <View className="h-3.5 w-[3px] rounded-full bg-auth-brand" />
            <View className="h-5 w-[3px] rounded-full bg-auth-brand" />
            <View className="h-3 w-[3px] rounded-full bg-auth-brand" />
            <View className="h-1.5 w-[3px] rounded-full bg-auth-brand" />
          </View>
          <Text className="font-manrope-bold text-[13px] leading-[18px] text-auth-brand">
            {dictation === 'stopping' ? 'Finishing…' : 'Listening… tap the mic to stop'}
          </Text>
        </View>
      ) : null}

      {trayOpen ? (
        <View>
          <View className="flex-row gap-[6px] pb-[10px]">
            <SourceTab icon="camera" label="Camera" onPress={onPickCamera} disabled={sending} />
            <SourceTab icon="image" label="Gallery" onPress={onPickGallery} disabled={sending} />
            {/* The photo is read as a model sticker, so this tab is always the active kind. */}
            <SourceTab icon="scan" label="Sticker" on onPress={onPickCamera} disabled={sending} />
          </View>
          {photo ? (
            <View className="flex-row items-center gap-[10px] px-[4px] pb-[10px]">
              <View
                className="h-[56px] w-[72px] overflow-hidden rounded-[12px]"
                style={{ boxShadow: `0px 0px 0px 2px ${authColors.brand}` }}
              >
                <Image
                  source={{ uri: photo.uri }}
                  contentFit="cover"
                  accessibilityLabel="Photo ready to send"
                  accessibilityIgnoresInvertColors
                  style={{ width: 72, height: 56 }}
                />
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Remove photo"
                  hitSlop={12}
                  disabled={sending}
                  onPress={onRemovePhoto}
                  className="absolute right-[3px] top-[3px] h-[20px] w-[20px] items-center justify-center rounded-full bg-chat-photo-remove"
                >
                  <ChatIcon name="close" size={12} color={authColors.onBrand} strokeWidth={2.6} />
                </Pressable>
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Choose another photo"
                disabled={sending}
                onPress={onPickGallery}
                className="h-[56px] w-[56px] items-center justify-center rounded-[12px] border-[1.5px] border-dashed border-chat-dash"
              >
                <ChatIcon name="plus" color={authColors.brand} />
              </Pressable>
              <View className="min-w-0 flex-1">
                <View className="flex-row items-center gap-[4px]">
                  <LottieIcon name="chatSparkleBrand" size={18} />
                  <Text className="font-manrope-bold text-[12.5px] leading-[17px] text-auth-brand-pressed">
                    Fix-It will read this photo
                  </Text>
                </View>
                <Text className="font-manrope-semibold text-[12px] leading-[17px] text-auth-text-muted">
                  You check the model number before it’s used.
                </Text>
              </View>
            </View>
          ) : null}
        </View>
      ) : null}

      <View className="flex-row items-end gap-[8px]">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Add a photo"
          accessibilityState={{ expanded: trayOpen, disabled: sending }}
          disabled={sending}
          onPress={onToggleTray}
          className={`h-[44px] w-[44px] items-center justify-center rounded-[22px] ${
            trayOpen ? 'bg-auth-brand' : 'bg-auth-brand-soft'
          }`}
          style={({ pressed }) => (pressed ? { opacity: 0.7 } : undefined)}
        >
          <ChatIcon name="camera" color={trayOpen ? authColors.onBrand : authColors.brand} />
        </Pressable>

        <View
          className={`min-h-[44px] min-w-0 flex-1 justify-center bg-auth-background px-[16px] ${frame}`}
          // Plain style so the pill shape holds on Android.
          style={{ borderRadius: 22, overflow: 'hidden' }}
        >
          {dictating ? (
            <ScrollView
              ref={previewRef}
              className="max-h-24"
              contentContainerClassName="py-[10px]"
              onContentSizeChange={() => previewRef.current?.scrollToEnd({ animated: false })}
            >
              <Text accessibilityLabel="Your message" className="font-manrope-medium text-[14px] leading-[19px] text-auth-text">
                {typed}
                <Text className="text-auth-text-secondary">{spoken || (draft ? '' : placeholder)}</Text>
              </Text>
            </ScrollView>
          ) : (
            <TextInput
              className="max-h-24 py-[10px] font-manrope-medium text-[14px] leading-[19px] text-auth-text"
              value={photo ? '' : draft}
              onChangeText={onChangeText}
              placeholder={photo ? 'Photo ready: tap send' : placeholder}
              placeholderTextColor={authColors.textMuted}
              selectionColor={authColors.brand}
              multiline
              editable={editable && !photo}
              accessibilityLabel="Your message"
            />
          )}
          {overLimit ? (
            <Text className="pb-2 text-right font-manrope-bold text-[12px] leading-[16px] text-auth-error">
              {length.toLocaleString('en-US')} / {MAX_CHAT_MESSAGE_LENGTH.toLocaleString('en-US')}
            </Text>
          ) : null}
        </View>

        <MicButton
          state={micState}
          disabled={!canSend || sending || dictation === 'stopping' || photo !== null}
          onPress={onMicPress}
        />

        {/* Base styles come from className; `style` carries only the pressed state. */}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={photo ? 'Send photo' : sendError ? 'Retry sending message' : 'Send message'}
          accessibilityHint={dictating ? 'Stops dictation. Nothing is sent yet.' : undefined}
          accessibilityState={{ disabled: sendDisabled, busy: sending }}
          disabled={sendDisabled}
          onPress={onSend}
          className={`h-[44px] w-[44px] items-center justify-center rounded-[22px] bg-auth-brand ${
            sendDisabled && !sending ? 'opacity-40' : ''
          }`}
          style={({ pressed }) => (pressed && !sendDisabled ? { backgroundColor: authColors.brandPressed } : undefined)}
        >
          {sending ? (
            <ActivityIndicator size="small" color={authColors.onBrand} />
          ) : (
            <ChatIcon name={sendError && !photo ? 'refresh' : 'send'} size={18} color={authColors.onBrand} />
          )}
        </Pressable>
      </View>
    </View>
  );
}

/** Mockup `.src-tabs button`: 40dp, soft fill; the active one has a brand ring. */
function SourceTab({
  icon,
  label,
  on = false,
  disabled,
  onPress,
}: {
  icon: ChatIconName;
  label: string;
  on?: boolean;
  disabled: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: on, disabled }}
      disabled={disabled}
      onPress={onPress}
      className={`h-[44px] flex-1 flex-row items-center justify-center gap-[6px] rounded-[12px] ${
        on ? 'border-[1.5px] border-auth-brand bg-auth-brand-soft' : 'bg-auth-background'
      }`}
      style={({ pressed }) => (pressed ? { opacity: 0.7 } : undefined)}
    >
      <ChatIcon name={icon} size={18} color={on ? authColors.brandPressed : authColors.textSecondary} />
      <Text
        className={`font-manrope-bold text-[12px] leading-[16px] ${on ? 'text-auth-brand-pressed' : 'text-auth-text-secondary'}`}
      >
        {label}
      </Text>
    </Pressable>
  );
}
