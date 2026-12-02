import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { randomUUID } from 'expo-crypto';
import { Stack, useLocalSearchParams } from 'expo-router';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { AuthPrimaryButton } from '@/components/auth/AuthPrimaryButton';
import { FormMessage } from '@/components/auth/FormMessage';
import { ChatMessage } from '@/components/diagnosis/ChatMessage';
import { TechnicianRequiredBanner } from '@/components/diagnosis/TechnicianRequiredBanner';
import { applyTurnProgress, isTechnicianRequired } from '@/lib/appliance-diagnoses';
import { ScanSecondaryButton } from '@/components/scan/ScanButtons';
import { colors, fontFamily, spacing } from '@/constants/theme';
import { useAuth } from '@/context/AuthContext';
import { ApiError } from '@/lib/api';
import { getApiErrorMessage } from '@/lib/api-error';
import { getAppliance } from '@/lib/appliance-api';
import {
  getDiagnosisSession,
  listAllDiagnosisMessages,
  requestInitialReply,
  sendDiagnosisMessage,
} from '@/lib/diagnosis-api';
import {
  chatErrorMessage,
  chatMessageError,
  MAX_CHAT_MESSAGE_LENGTH,
  mergeMessages,
  mergeTurn,
  needsInitialReply,
} from '@/lib/diagnosis-chat';
import type { DiagnosisMessage, DiagnosisSession } from '@/types/home';

const NAV_BAR_HEIGHT = 44;

function errorParts(error: unknown): { code: string; status: number } {
  return error instanceof ApiError ? { code: error.code, status: error.status } : { code: 'UNKNOWN', status: 0 };
}

/**
 * The diagnosis conversation. It always renders persisted messages: the first
 * is the intake the user submitted; the first AI reply is requested from the
 * idempotent POST /diagnosis/:id/initial-reply, and follow-ups go through
 * POST /diagnosis/:id/messages with a requestId reused on retry.
 */
export default function DiagnosisChat() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const sessionId = Array.isArray(id) ? id[0] : id;
  const { accessToken } = useAuth();
  const insets = useSafeAreaInsets();
  const listRef = useRef<FlatList<DiagnosisMessage>>(null);

  const [loadState, setLoadState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [loadError, setLoadError] = useState<string | null>(null);
  const [session, setSession] = useState<DiagnosisSession | null>(null);
  const [title, setTitle] = useState('Diagnosis');
  const [messages, setMessages] = useState<DiagnosisMessage[]>([]);

  const [firstReply, setFirstReply] = useState<'idle' | 'pending' | 'failed'>('idle');
  const [firstReplyError, setFirstReplyError] = useState<string | null>(null);
  const firstReplyInFlight = useRef(false);

  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const sendingRef = useRef(false);
  // The last unsent message keeps its requestId so a retry is deduplicated.
  const pendingSend = useRef<{ requestId: string; content: string } | null>(null);

  const generateFirstReply = useCallback(async () => {
    if (!sessionId || firstReplyInFlight.current) return;
    firstReplyInFlight.current = true;
    setFirstReply('pending');
    setFirstReplyError(null);
    try {
      const turn = await requestInitialReply(accessToken, sessionId);
      setMessages((current) => mergeTurn(current, turn));
      setSession((current) => (current ? applyTurnProgress(current, turn.progress) : current));
      setFirstReply('idle');
    } catch (error) {
      const { code, status } = errorParts(error);
      if (code === 'INITIAL_REPLY_NOT_AVAILABLE') {
        // The conversation moved on elsewhere; show what is stored instead.
        try {
          const stored = await listAllDiagnosisMessages(accessToken, sessionId);
          setMessages((current) => mergeMessages(current, stored));
          setFirstReply('idle');
          return;
        } catch {
          // Fall through to the retryable error below.
        }
      }
      setFirstReply('failed');
      setFirstReplyError(chatErrorMessage(code, status));
    } finally {
      firstReplyInFlight.current = false;
    }
  }, [accessToken, sessionId]);

  const load = useCallback(async () => {
    if (!sessionId) {
      setLoadState('error');
      setLoadError('This diagnosis could not be found.');
      return;
    }
    setLoadState('loading');
    setLoadError(null);
    try {
      const [loadedSession, loadedMessages] = await Promise.all([
        getDiagnosisSession(accessToken, sessionId),
        listAllDiagnosisMessages(accessToken, sessionId),
      ]);
      setSession(loadedSession);
      setMessages(loadedMessages);
      setLoadState('ready');

      if (loadedSession.applianceId) {
        getAppliance(accessToken, loadedSession.applianceId)
          .then((appliance) => setTitle(appliance.brand))
          .catch(() => undefined);
      }
      // Only a conversation still waiting for its first reply asks for one;
      // reopening an answered chat never triggers another.
      if (loadedSession.status === 'OPEN' && needsInitialReply(loadedMessages)) {
        void generateFirstReply();
      }
    } catch (error) {
      setLoadState('error');
      setLoadError(
        error instanceof ApiError && error.code === 'SESSION_NOT_FOUND'
          ? 'This diagnosis could not be found.'
          : getApiErrorMessage(error, 'We could not open this diagnosis. Please try again.'),
      );
    }
  }, [accessToken, generateFirstReply, sessionId]);

  // Load once per session id. Token refreshes must not reload the chat.
  const loadedFor = useRef<string | null>(null);
  useEffect(() => {
    if (!sessionId || loadedFor.current === sessionId) return;
    loadedFor.current = sessionId;
    void load();
  }, [load, sessionId]);

  async function send(): Promise<void> {
    if (!sessionId || sendingRef.current) return;
    const validation = chatMessageError(draft);
    if (validation) {
      setSendError(validation);
      return;
    }
    const content = draft.trim();
    const request =
      pendingSend.current && pendingSend.current.content === content
        ? pendingSend.current
        : { requestId: randomUUID(), content };
    pendingSend.current = request;

    sendingRef.current = true;
    setSending(true);
    setSendError(null);
    try {
      const turn = await sendDiagnosisMessage(accessToken, sessionId, request.requestId, request.content);
      setMessages((current) => mergeTurn(current, turn));
      if (turn.progress.status === 'COMPLETED') {
        setSession((current) => (current ? { ...current, status: 'COMPLETED' } : current));
      }
      // Mirror the backend verdict so the safety banner shows as soon as it is set.
      setSession((current) => (current ? applyTurnProgress(current, turn.progress) : current));
      pendingSend.current = null;
      setDraft('');
    } catch (error) {
      const { code, status } = errorParts(error);
      if (code === 'SESSION_CLOSED') {
        setSession((current) => (current ? { ...current, status: 'COMPLETED' } : current));
      }
      setSendError(code === 'VALIDATION_ERROR' ? 'That message could not be sent. Check it and try again.' : chatErrorMessage(code, status));
    } finally {
      sendingRef.current = false;
      setSending(false);
    }
  }

  const screenOptions = <Stack.Screen options={{ title }} />;

  if (loadState === 'loading') {
    return (
      <View style={[styles.screen, styles.center]}>
        {screenOptions}
        <ActivityIndicator color={colors.brand} accessibilityLabel="Opening your diagnosis" />
      </View>
    );
  }

  if (loadState === 'error' || !session) {
    return (
      <SafeAreaView style={[styles.screen, styles.centerPadded]} edges={['bottom', 'left', 'right']}>
        {screenOptions}
        <FormMessage message={loadError ?? 'We could not open this diagnosis. Please try again.'} />
        <View style={styles.loadRetry}>
          <AuthPrimaryButton label="Try again" onPress={() => void load()} />
        </View>
      </SafeAreaView>
    );
  }

  const open = session.status === 'OPEN';
  const awaitingFirstReply = needsInitialReply(messages);
  const canSend = open && !awaitingFirstReply && firstReply !== 'pending';
  const sendDisabled = !canSend || sending || !draft.trim();

  const footer = (
    <View style={styles.footer}>
      {firstReply === 'pending' ? (
        <View style={styles.thinking} accessibilityLiveRegion="polite">
          <ActivityIndicator size="small" color={colors.brand} />
          <Text style={styles.thinkingText}>Fix-It is looking into your problem…</Text>
        </View>
      ) : null}
      {firstReply === 'failed' && awaitingFirstReply ? (
        <View style={styles.footerBlock}>
          <FormMessage message={firstReplyError ?? 'The assistant could not answer right now.'} />
          <ScanSecondaryButton label="Try again" icon="refresh" onPress={() => void generateFirstReply()} />
        </View>
      ) : null}
      {sending ? (
        <View style={styles.thinking} accessibilityLiveRegion="polite">
          <ActivityIndicator size="small" color={colors.brand} />
          <Text style={styles.thinkingText}>Fix-It is thinking…</Text>
        </View>
      ) : null}
    </View>
  );

  return (
    <SafeAreaView style={styles.screen} edges={['bottom', 'left', 'right']}>
      {screenOptions}
      <KeyboardAvoidingView
        style={styles.flex}
        behavior="padding"
        keyboardVerticalOffset={Platform.OS === 'ios' ? insets.top + NAV_BAR_HEIGHT : 0}
      >
        {isTechnicianRequired(session) ? <TechnicianRequiredBanner /> : null}
        <FlatList
          ref={listRef}
          style={styles.flex}
          data={messages}
          keyExtractor={(message) => message.id}
          renderItem={({ item }) => <ChatMessage message={item} />}
          contentContainerStyle={styles.list}
          ItemSeparatorComponent={Separator}
          ListFooterComponent={footer}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
          onContentSizeChange={() => listRef.current?.scrollToEnd({ animated: true })}
        />

        {open ? (
          <View style={styles.composer}>
            {sendError ? (
              <View style={styles.sendError}>
                <FormMessage message={sendError} />
              </View>
            ) : null}
            <View style={styles.composerRow}>
              <TextInput
                style={styles.input}
                value={draft}
                onChangeText={(value) => {
                  setDraft(value);
                  if (sendError) setSendError(null);
                }}
                placeholder={awaitingFirstReply ? 'Waiting for the first answer…' : 'Reply to Fix-It'}
                placeholderTextColor={colors.muted}
                selectionColor={colors.brand}
                multiline
                maxLength={MAX_CHAT_MESSAGE_LENGTH}
                editable={canSend && !sending}
                accessibilityLabel="Your message"
              />
              {/* Base styles must come from className in this NativeWind setup;
                  `style` only carries the transient pressed state. */}
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={sendError ? 'Retry sending message' : 'Send message'}
                accessibilityState={{ disabled: sendDisabled, busy: sending }}
                disabled={sendDisabled}
                onPress={() => void send()}
                hitSlop={6}
                className={`h-[46px] w-[46px] items-center justify-center rounded-full bg-brand ${
                  sendDisabled && !sending ? 'opacity-40' : ''
                }`}
                style={({ pressed }) => (pressed && !sendDisabled ? styles.sendPressed : undefined)}
              >
                {sending ? (
                  <ActivityIndicator size="small" color={colors.white} />
                ) : sendError ? (
                  <Ionicons name="refresh" size={20} color={colors.white} />
                ) : (
                  // The paper-plane glyph sits slightly left of centre; nudge it.
                  <Ionicons name="send" size={18} color={colors.white} style={styles.sendIcon} />
                )}
              </Pressable>
            </View>
          </View>
        ) : (
          <View style={styles.closed}>
            <Text style={styles.closedText}>This diagnosis is closed. Start a new one from the home screen.</Text>
          </View>
        )}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function Separator() {
  return <View style={styles.separator} />;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  flex: { flex: 1 },
  center: { alignItems: 'center', justifyContent: 'center' },
  centerPadded: { justifyContent: 'center', paddingHorizontal: spacing.screen },
  loadRetry: { marginTop: spacing.xl },
  list: { paddingHorizontal: spacing.screen, paddingTop: spacing.lg, paddingBottom: spacing.xl },
  separator: { height: spacing.xl },
  footer: { marginTop: spacing.xl, gap: spacing.md },
  footerBlock: { gap: spacing.md },
  thinking: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  thinkingText: { fontFamily: fontFamily.medium, fontSize: 14, lineHeight: 20, color: colors.secondary },
  composer: {
    borderTopWidth: 1,
    borderTopColor: colors.border,
    backgroundColor: colors.surface,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    paddingBottom: spacing.md,
  },
  sendError: { marginBottom: spacing.md },
  composerRow: { flexDirection: 'row', alignItems: 'flex-end', gap: spacing.sm },
  input: {
    flex: 1,
    minHeight: 46,
    maxHeight: 140,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: colors.border,
    backgroundColor: colors.background,
    paddingHorizontal: spacing.lg,
    paddingTop: 12,
    paddingBottom: 12,
    fontFamily: fontFamily.medium,
    fontSize: 15,
    lineHeight: 21,
    color: colors.heading,
  },
  sendPressed: { backgroundColor: colors.brandPressed },
  sendIcon: { marginLeft: 3 },
  closed: {
    borderTopWidth: 1,
    borderTopColor: colors.border,
    backgroundColor: colors.surface,
    paddingHorizontal: spacing.screen,
    paddingVertical: spacing.lg,
  },
  closedText: { fontFamily: fontFamily.medium, fontSize: 14, lineHeight: 20, color: colors.secondary, textAlign: 'center' },
});
