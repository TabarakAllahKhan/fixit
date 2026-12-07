import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Keyboard, KeyboardAvoidingView, Platform, Pressable, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { randomUUID } from 'expo-crypto';
import { Stack, useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AuthPrimaryButton } from '@/components/auth/AuthPrimaryButton';
import { ChatComposer } from '@/components/diagnosis/ChatComposer';
import { ChatErrorNotice } from '@/components/diagnosis/ChatErrorNotice';
import { ChatHeader } from '@/components/diagnosis/ChatHeader';
import { ChatMessage } from '@/components/diagnosis/ChatMessage';
import { DiagnosisDeletion } from '@/components/diagnosis/DiagnosisDeletion';
import { DiagnosisUnavailable } from '@/components/diagnosis/DiagnosisUnavailable';
import { FixConfirmationCard } from '@/components/diagnosis/FixConfirmationCard';
import { FixitAvatar } from '@/components/diagnosis/FixitAvatar';
import { TechnicianRequiredBanner } from '@/components/diagnosis/TechnicianRequiredBanner';
import { colors } from '@/constants/theme';
import { useAuth } from '@/context/AuthContext';
import { useDeleteDiagnosis } from '@/hooks/useDeleteDiagnosis';
import { useFixConfirmation } from '@/hooks/useFixConfirmation';
import { useKeyboardVisible } from '@/hooks/useKeyboardVisible';
import { useVoiceDictation } from '@/hooks/useVoiceDictation';
import { ApiError } from '@/lib/api';
import { getApiErrorMessage } from '@/lib/api-error';
import { getAppliance } from '@/lib/appliance-api';
import { applyTurnProgress, getSessionState, isTechnicianRequired } from '@/lib/appliance-diagnoses';
import {
  getDiagnosisSession,
  listAllDiagnosisMessages,
  requestInitialReply,
  sendDiagnosisMessage,
} from '@/lib/diagnosis-api';
import {
  chatErrorMessage,
  chatMessageError,
  formatMessageTime,
  isGroupedWithPrevious,
  mergeMessages,
  mergeTurn,
  needsInitialReply,
} from '@/lib/diagnosis-chat';
import { confirmationView, latestChallenge } from '@/lib/diagnosis-completion';
import { isDiagnosisDeleted, isSessionGone, markDiagnosisDeleted } from '@/lib/diagnosis-deletion';
import { mergeTranscript } from '@/lib/voice-dictation';
import type { DiagnosisMessage, DiagnosisSession } from '@/types/home';

/** How often the relative message times refresh. */
const CLOCK_TICK_MS = 60_000;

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
  const keyboardVisible = useKeyboardVisible();
  const listRef = useRef<FlatList<DiagnosisMessage>>(null);

  const [loadState, setLoadState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [loadError, setLoadError] = useState<string | null>(null);
  const [session, setSession] = useState<DiagnosisSession | null>(null);
  const [title, setTitle] = useState('Diagnosis');
  const [modelNumber, setModelNumber] = useState<string | null>(null);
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

  // The session was deleted, here or elsewhere.
  const router = useRouter();
  const [gone, setGone] = useState(false);
  const leave = useCallback(
    () => (router.canGoBack() ? router.back() : router.replace('/diagnoses' as Href)),
    [router],
  );
  const deletion = useDeleteDiagnosis({ onDeleted: leave });
  const { isDeleting } = deletion;

  /** True when a failure means the session no longer exists; late results are then dropped. */
  const noticeGone = useCallback(
    async (error: unknown): Promise<boolean> => {
      if (!sessionId) return false;
      // Deleted (or being deleted) from this screen: it is about to leave.
      if (isDiagnosisDeleted(sessionId) || isDeleting()) return true;
      const missing = await isSessionGone(error, () => getDiagnosisSession(accessToken, sessionId));
      if (!missing) return false;
      // Our own delete may have started or finished during the re-read.
      if (!isDiagnosisDeleted(sessionId) && !isDeleting()) {
        markDiagnosisDeleted(sessionId);
        setGone(true);
      }
      return true;
    },
    [accessToken, isDeleting, sessionId],
  );

  // Completion comes only from the server's session snapshot.
  const {
    state: fixState,
    handle: handleFix,
    confirm: confirmFix,
    dismiss: dismissFix,
  } = useFixConfirmation(sessionId ?? '', setSession, noticeGone);

  const generateFirstReply = useCallback(async () => {
    if (!sessionId || firstReplyInFlight.current) return;
    firstReplyInFlight.current = true;
    setFirstReply('pending');
    setFirstReplyError(null);
    try {
      const turn = await requestInitialReply(accessToken, sessionId);
      if (isDiagnosisDeleted(sessionId)) return;
      setMessages((current) => mergeTurn(current, turn));
      setSession((current) => (current ? applyTurnProgress(current, turn.progress) : current));
      setFirstReply('idle');
      // The intake describes a problem, so its reply is never auto-confirmed.
      // Only an open session with no stored verdict asks for a first reply.
      void handleFix(
        { ...turn.progress, resolution: undefined },
        applyTurnProgress({ status: 'OPEN', verdict: null } as DiagnosisSession, turn.progress),
      );
    } catch (error) {
      if (await noticeGone(error)) return;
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
  }, [accessToken, handleFix, noticeGone, sessionId]);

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
      // A reopened chat may offer its last challenge; it never auto-confirms.
      void handleFix(latestChallenge(loadedMessages), loadedSession);

      if (loadedSession.applianceId) {
        getAppliance(accessToken, loadedSession.applianceId)
          .then((appliance) => {
            setTitle(appliance.brand);
            setModelNumber(appliance.modelNumber);
          })
          .catch(() => undefined);
      }
      // Only a conversation still waiting for its first reply asks for one;
      // reopening an answered chat never triggers another.
      if (loadedSession.status === 'OPEN' && needsInitialReply(loadedMessages)) {
        void generateFirstReply();
      }
    } catch (error) {
      if (await noticeGone(error)) {
        setGone(true);
        return;
      }
      setLoadState('error');
      setLoadError(getApiErrorMessage(error, 'We could not open this diagnosis. Please try again.'));
    }
  }, [accessToken, generateFirstReply, handleFix, noticeGone, sessionId]);

  // Dictated words join the draft; like typing, they clear a stale send error.
  const voice = useVoiceDictation(
    useCallback((transcript: string) => {
      setDraft((current) => mergeTranscript(current, transcript).text);
      setSendError(null);
    }, []),
  );

  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), CLOCK_TICK_MS);
    return () => clearInterval(timer);
  }, []);

  // Load once per session id. Token refreshes must not reload the chat.
  const loadedFor = useRef<string | null>(null);
  useEffect(() => {
    if (!sessionId || loadedFor.current === sessionId) return;
    loadedFor.current = sessionId;
    void load();
  }, [load, sessionId]);

  async function send(): Promise<void> {
    if (!sessionId || sendingRef.current || fixState.status === 'confirming') return;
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
      if (isDiagnosisDeleted(sessionId)) return;
      setMessages((current) => mergeTurn(current, turn));
      if (turn.progress.status === 'COMPLETED') {
        setSession((current) => (current ? { ...current, status: 'COMPLETED' } : current));
      }
      // Mirror the backend verdict so the safety banner shows as soon as it is set.
      setSession((current) => (current ? applyTurnProgress(current, turn.progress) : current));
      pendingSend.current = null;
      setDraft('');
      // A new turn replaces any earlier challenge.
      if (session) void handleFix(turn.progress, applyTurnProgress(session, turn.progress));
    } catch (error) {
      if (await noticeGone(error)) return;
      const { code, status } = errorParts(error);
      if (code === 'SESSION_CLOSED') {
        setSession((current) => (current ? { ...current, status: 'COMPLETED' } : current));
        // Show the persisted verdict; the closed state above stands if this fails.
        getDiagnosisSession(accessToken, sessionId)
          .then(setSession)
          .catch(() => undefined);
      }
      setSendError(code === 'VALIDATION_ERROR' ? 'That message could not be sent. Check it and try again.' : chatErrorMessage(code, status));
    } finally {
      sendingRef.current = false;
      setSending(false);
    }
  }

  const screenOptions = <Stack.Screen options={{ title, headerShown: false }} />;

  if (gone) {
    return (
      <View className="flex-1 bg-background">
        <Stack.Screen options={{ title: 'Diagnosis', headerShown: false }} />
        <ChatHeader title="Diagnosis" />
        <DiagnosisUnavailable onBack={() => router.dismissTo('/diagnoses' as Href)} />
      </View>
    );
  }

  if (loadState === 'loading') {
    return (
      <View className="flex-1 bg-background">
        {screenOptions}
        <ChatHeader title={title} />
        <View className="flex-1 items-center justify-center">
          <ActivityIndicator color={colors.brand} accessibilityLabel="Opening your diagnosis" />
        </View>
      </View>
    );
  }

  if (loadState === 'error' || !session) {
    return (
      <View className="flex-1 bg-background">
        {screenOptions}
        <ChatHeader title={title} />
        <View className="flex-1 justify-center gap-4 px-4" style={{ paddingBottom: insets.bottom }}>
          <ChatErrorNotice message={loadError ?? 'We could not open this diagnosis. Please try again.'} />
          <AuthPrimaryButton label="Try again" onPress={() => void load()} />
        </View>
      </View>
    );
  }

  const open = session.status === 'OPEN';
  const awaitingFirstReply = needsInitialReply(messages);
  const fix = confirmationView(fixState, session);
  const canSend = open && !awaitingFirstReply && firstReply !== 'pending' && !fix.composerLocked;
  const meta = [modelNumber, session.errorCode].filter(Boolean).join(' · ');

  /** While dictating, Send only stops listening so the text can be reviewed. */
  function pressSend(): void {
    if (voice.status !== 'idle') {
      voice.stop();
      return;
    }
    voice.clearError();
    void send();
  }

  function pressMic(): void {
    if (voice.status === 'idle') void voice.start();
    else voice.stop();
  }

  const footer = (
    <View className="gap-3 pt-4">
      {firstReply === 'pending' ? <Working label="Fix-It is looking into your problem…" /> : null}
      {firstReply === 'failed' && awaitingFirstReply ? (
        <View className="gap-3">
          <ChatErrorNotice message={firstReplyError ?? 'The assistant could not answer right now.'} />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Try again"
            onPress={() => void generateFirstReply()}
            className="h-11 flex-row items-center justify-center gap-2 rounded-pill border border-border-input bg-surface"
            style={({ pressed }) => (pressed ? { opacity: 0.7 } : undefined)}
          >
            <Ionicons name="refresh" size={18} color={colors.brand} />
            <Text className="font-manrope-bold text-body text-brand">Try again</Text>
          </Pressable>
        </View>
      ) : null}
      {sending ? <Working label="Fix-It is thinking…" /> : null}
      {fix.card && !sending ? (
        <FixConfirmationCard
          card={fix.card}
          needsPart={session.verdict === 'NEEDS_PART'}
          onConfirm={() => void confirmFix()}
          onDismiss={dismissFix}
        />
      ) : null}
    </View>
  );

  return (
    <View className="flex-1 bg-background" style={{ paddingLeft: insets.left, paddingRight: insets.right }}>
      {screenOptions}
      <ChatHeader
        title={title}
        meta={meta}
        state={getSessionState(session)}
        menuOpen={deletion.stage.step === 'menu'}
        onMore={(anchor) => {
          Keyboard.dismiss();
          deletion.openMenu(session.id, anchor);
        }}
      />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
        {session.verdict === 'TECHNICIAN_REQUIRED' ? (
          <TechnicianRequiredBanner open={isTechnicianRequired(session)} />
        ) : null}
        <FlatList
          ref={listRef}
          className="flex-1"
          data={messages}
          extraData={now}
          keyExtractor={(message) => message.id}
          renderItem={({ item, index }) => {
            const grouped = isGroupedWithPrevious(messages, index);
            return (
              <View className={index === 0 ? '' : grouped ? 'pt-1.5' : 'pt-4'}>
                <ChatMessage message={item} grouped={grouped} timestamp={formatMessageTime(item.createdAt, now)} />
              </View>
            );
          }}
          contentContainerClassName="p-4"
          ListFooterComponent={footer}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
          onContentSizeChange={() => listRef.current?.scrollToEnd({ animated: true })}
        />

        {open ? (
          <View className={fix.composerLocked ? 'opacity-50' : ''}>
            <ChatComposer
              draft={draft}
              onChangeText={(value) => {
                setDraft(value);
                if (sendError) setSendError(null);
                if (voice.error) voice.clearError();
              }}
              placeholder={
                fix.composerLocked
                  ? 'Marking as fixed…'
                  : awaitingFirstReply
                    ? 'Waiting for the first answer…'
                    : 'Type or speak your issue…'
              }
              editable={canSend && !sending}
              canSend={canSend}
              sending={sending}
              sendError={sendError}
              onSend={pressSend}
              dictation={voice.status}
              partial={voice.partial}
              voiceError={voice.error}
              voiceAvailable={voice.available}
              onMicPress={pressMic}
              onOpenSettings={voice.openSettings}
              paddingBottom={keyboardVisible ? 8 : Math.max(insets.bottom, 12)}
            />
          </View>
        ) : (
          <View
            className="flex-row items-center justify-center gap-2 border-t border-border bg-surface px-6 pt-4"
            style={{ paddingBottom: Math.max(insets.bottom, 16) }}
          >
            {session.verdict === 'FIXED' ? (
              <Ionicons name="checkmark-circle" size={18} color={colors.success} />
            ) : (
              <Ionicons name="lock-closed-outline" size={18} color={colors.textSecondary} />
            )}
            <Text className="shrink text-center font-manrope-medium text-body-sm text-secondary">
              {session.verdict === 'FIXED'
                ? 'Marked as fixed. Start a new diagnosis from the home screen.'
                : 'This diagnosis is closed. Start a new one from the home screen.'}
            </Text>
          </View>
        )}
      </KeyboardAvoidingView>
      <DiagnosisDeletion controller={deletion} replying={sending || firstReply === 'pending'} />
    </View>
  );
}

/** The assistant is working on a reply. */
function Working({ label }: { label: string }) {
  return (
    <View className="flex-row items-center gap-2" accessibilityLiveRegion="polite">
      <FixitAvatar />
      <Text className="shrink font-manrope-medium text-body-sm text-secondary">{label}</Text>
      <ActivityIndicator size="small" color={colors.brand} />
    </View>
  );
}
