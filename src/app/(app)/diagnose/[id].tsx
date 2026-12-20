import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Keyboard, Platform, Pressable, Text, View } from 'react-native';
import { randomUUID } from 'expo-crypto';
import * as ImagePicker from 'expo-image-picker';
import { StatusBar } from 'expo-status-bar';
import { Stack, useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppIconImage } from '@/components/auth/AppIconImage';
import type { ApplianceArtKind } from '@/components/auth/ApplianceArt';
import { AuthPrimaryButton } from '@/components/auth/AuthPrimaryButton';
import { ChatComposer, type ComposerPhoto } from '@/components/diagnosis/ChatComposer';
import { ChatErrorNotice } from '@/components/diagnosis/ChatErrorNotice';
import { ChatHeader } from '@/components/diagnosis/ChatHeader';
import { ChatIcon } from '@/components/diagnosis/ChatIcon';
import { ChatMessage } from '@/components/diagnosis/ChatMessage';
import { ChatToast } from '@/components/diagnosis/ChatToast';
import { ClosedRecap } from '@/components/diagnosis/ClosedRecap';
import { DiagnosisDeletion } from '@/components/diagnosis/DiagnosisDeletion';
import { DiagnosisUnavailable } from '@/components/diagnosis/DiagnosisUnavailable';
import { FixConfirmationCard } from '@/components/diagnosis/FixConfirmationCard';
import { FinishedScreen } from '@/components/diagnosis/FinishedScreen';
import { MessageActions } from '@/components/diagnosis/MessageActions';
import { QuickReplies, type QuickReply } from '@/components/diagnosis/QuickReplies';
import { ReportCard } from '@/components/diagnosis/ReportCard';
import { KeyboardAvoider } from '@/components/diagnosis/DiagnosisIntakeForm';
import { TechnicianRequiredBanner } from '@/components/diagnosis/TechnicianRequiredBanner';
import { authColors, authShadows } from '@/constants/theme';
import { useAuth } from '@/context/AuthContext';
import { useDeleteDiagnosis } from '@/hooks/useDeleteDiagnosis';
import { useFixConfirmation } from '@/hooks/useFixConfirmation';
import { useKeyboardScroll } from '@/hooks/useKeyboardScroll';
import { useKeyboardVisible } from '@/hooks/useKeyboardVisible';
import { useVoiceDictation } from '@/hooks/useVoiceDictation';
import { ApiError } from '@/lib/api';
import { getApiErrorMessage } from '@/lib/api-error';
import { getAppliance } from '@/lib/appliance-api';
import { getApplianceIconKind, type ApplianceIconKind } from '@/lib/appliance-card';
import { applyTurnProgress, getSessionState, isTechnicianRequired } from '@/lib/appliance-diagnoses';
import {
  closeDiagnosisUnresolved,
  getDiagnosisSession,
  listAllDiagnosisMessages,
  reportAiResponse,
  requestInitialReply,
  sendDiagnosisMessage,
  sendDiagnosisPhoto,
} from '@/lib/diagnosis-api';
import {
  assistantDetails,
  chatErrorMessage,
  chatMessageError,
  formatMessageTime,
  isGroupedWithPrevious,
  mergeMessages,
  mergeTurn,
  needsInitialReply,
} from '@/lib/diagnosis-chat';
import {
  actionTargetId,
  answerCopyText,
  FIXED_CLAIM_TEXT,
  modelConfirmationText,
  modelEditDraft,
  NO_MODEL_TEXT,
  photoReadView,
  photoThumbnailUri,
  recapCounts,
} from '@/lib/diagnosis-chat-actions';
import { confirmationView, latestChallenge } from '@/lib/diagnosis-completion';
import { reportErrorMessage, type ReportInput } from '@/lib/diagnosis-report';
import { formatSessionDate } from '@/lib/home-presentation';
import { isDiagnosisDeleted, isSessionGone, markDiagnosisDeleted } from '@/lib/diagnosis-deletion';
import { mergeTranscript } from '@/lib/voice-dictation';
import type { DiagnosisMessage, DiagnosisSession } from '@/types/home';

/** How often the relative message times refresh. */
const CLOCK_TICK_MS = 60_000;

/** How long a toast stays. */
const TOAST_MS = 2600;

const KIND_LABEL: Record<ApplianceIconKind, string> = {
  washer: 'Washer',
  dishwasher: 'Dishwasher',
  kettle: 'Kettle',
  fridge: 'Fridge',
  ac: 'Air conditioner',
  micro: 'Microwave',
  tv: 'TV',
  plug: 'Appliance',
};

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
  const { containerRef, offset, measureOffset, keyboardOverlap } = useKeyboardScroll();
  const listRef = useRef<FlatList<DiagnosisMessage>>(null);

  const [loadState, setLoadState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [loadError, setLoadError] = useState<string | null>(null);
  const [session, setSession] = useState<DiagnosisSession | null>(null);
  const [title, setTitle] = useState('Diagnosis');
  const [modelNumber, setModelNumber] = useState<string | null>(null);
  const [messages, setMessages] = useState<DiagnosisMessage[]>([]);
  const [applianceKind, setApplianceKind] = useState<ApplianceIconKind>('plug');

  // Photo of the model sticker (camera button tray).
  const [trayOpen, setTrayOpen] = useState(false);
  const [photo, setPhoto] = useState<ComposerPhoto | null>(null);
  const [photoError, setPhotoError] = useState<string | null>(null);
  // The photo being sent keeps its requestId so a retry is deduplicated.
  const pendingPhoto = useRef<{ requestId: string; uri: string } | null>(null);

  // Report, Copy and Mark done belong to the newest answer only: each is keyed
  // by that message's id, so it disappears as soon as the chat continues.
  const [reportFor, setReportFor] = useState<string | null>(null);
  const [reportSending, setReportSending] = useState(false);
  const [reportError, setReportError] = useState<string | null>(null);
  const [reportedIds, setReportedIds] = useState<ReadonlySet<string>>(new Set());
  const [markDoneFor, setMarkDoneFor] = useState<string | null>(null);
  const [closing, setClosing] = useState(false);
  const [closeError, setCloseError] = useState<string | null>(null);
  const closingRef = useRef(false);
  const [toast, setToast] = useState<string | null>(null);
  const [composerHeight, setComposerHeight] = useState(0);
  // The "Fixed!" screen shows when the backend confirms FIXED during this visit.
  const [finishedOpen, setFinishedOpen] = useState(false);
  const wasOpen = useRef(false);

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
            setApplianceKind(getApplianceIconKind(appliance));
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

  useEffect(() => {
    if (!toast) return undefined;
    const timer = setTimeout(() => setToast(null), TOAST_MS);
    return () => clearTimeout(timer);
  }, [toast]);

  // Only a confirmation seen during this visit celebrates; a reopened chat does not.
  useEffect(() => {
    if (!session) return;
    if (session.status === 'OPEN') wasOpen.current = true;
    else if (wasOpen.current && session.verdict === 'FIXED') {
      wasOpen.current = false;
      setFinishedOpen(true);
    }
  }, [session]);

  // Load once per session id. Token refreshes must not reload the chat.
  const loadedFor = useRef<string | null>(null);
  useEffect(() => {
    if (!sessionId || loadedFor.current === sessionId) return;
    loadedFor.current = sessionId;
    void load();
  }, [load, sessionId]);

  /** Sends the draft, or `override` (a quick reply) without touching the draft. */
  async function send(override?: string): Promise<void> {
    if (!sessionId || sendingRef.current || fixState.status === 'confirming') return;
    const text = override ?? draft;
    const validation = chatMessageError(text);
    if (validation) {
      setSendError(validation);
      return;
    }
    const content = text.trim();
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
      if (override === undefined) setDraft('');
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

  async function pickPhoto(source: 'camera' | 'gallery'): Promise<void> {
    setPhotoError(null);
    try {
      let result: ImagePicker.ImagePickerResult;
      if (source === 'camera') {
        const permission = await ImagePicker.requestCameraPermissionsAsync();
        if (!permission.granted) {
          setPhotoError('Camera access is off. Allow it in Settings, or choose a photo from your gallery.');
          return;
        }
        result = await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 0.7 });
      } else {
        result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.7 });
      }
      // Cancelling leaves things as they are; it is not an error.
      if (result.canceled) return;
      const uri = result.assets?.[0]?.uri;
      if (!uri) {
        setPhotoError('That photo could not be opened. Try another one.');
        return;
      }
      pendingPhoto.current = null;
      setPhoto({ uri });
    } catch {
      setPhotoError(
        source === 'camera'
          ? 'The camera could not be opened. Choose a photo from your gallery instead.'
          : 'That photo could not be opened. Try another one.',
      );
    }
  }

  function closeTray(): void {
    setTrayOpen(false);
    setPhoto(null);
    setPhotoError(null);
  }

  /** Uploads the picked photo; the backend reads the sticker and replies (POST /diagnosis/:id/photos). */
  async function sendPhoto(): Promise<void> {
    if (!sessionId || !photo || sendingRef.current || fixState.status === 'confirming') return;
    const request =
      pendingPhoto.current && pendingPhoto.current.uri === photo.uri
        ? pendingPhoto.current
        : { requestId: randomUUID(), uri: photo.uri };
    pendingPhoto.current = request;

    sendingRef.current = true;
    setSending(true);
    setSendError(null);
    try {
      const turn = await sendDiagnosisPhoto(accessToken, sessionId, request.requestId, request.uri);
      if (isDiagnosisDeleted(sessionId)) return;
      setMessages((current) => mergeTurn(current, turn));
      setSession((current) => (current ? applyTurnProgress(current, turn.progress) : current));
      pendingPhoto.current = null;
      setTrayOpen(false);
      setPhoto(null);
      if (session) void handleFix(turn.progress, applyTurnProgress(session, turn.progress));
    } catch (error) {
      if (await noticeGone(error)) return;
      const { code, status } = errorParts(error);
      if (code === 'SESSION_CLOSED') {
        setSession((current) => (current ? { ...current, status: 'COMPLETED' } : current));
        getDiagnosisSession(accessToken, sessionId)
          .then(setSession)
          .catch(() => undefined);
      }
      setSendError(
        code === 'VALIDATION_ERROR' ? 'That photo could not be read. Try a clearer one.' : chatErrorMessage(code, status),
      );
    } finally {
      sendingRef.current = false;
      setSending(false);
    }
  }

  /** Report flow: one POST per answer; the screen only collects the reason and the optional comment. */
  async function submitReport(messageId: string, report: ReportInput): Promise<void> {
    if (!sessionId || reportSending) return;
    setReportSending(true);
    setReportError(null);
    try {
      await reportAiResponse(accessToken, sessionId, messageId, report);
      setReportedIds((current) => new Set(current).add(messageId));
      setReportFor(null);
      setToast('Thanks. We will review this answer.');
    } catch (error) {
      const { code } = errorParts(error);
      if (code === 'REPORT_ALREADY_EXISTS') {
        setReportedIds((current) => new Set(current).add(messageId));
        setReportFor(null);
        setToast('You already reported this answer.');
      } else if (!(await noticeGone(error))) {
        setReportError(reportErrorMessage(code));
      }
    } finally {
      setReportSending(false);
    }
  }

  async function copyAnswer(message: DiagnosisMessage): Promise<void> {
    try {
      const Clipboard = await import('expo-clipboard');
      await Clipboard.setStringAsync(answerCopyText(message));
      setToast('Copied');
    } catch {
      // A build made before the clipboard module was added has no native part for it.
      setToast('Copy is not available in this build yet');
    }
  }

  /** "Not fixed, close": the backend closes the chat as unresolved (POST /diagnosis/:id/complete). */
  async function closeUnresolved(): Promise<void> {
    if (!sessionId || closingRef.current) return;
    closingRef.current = true;
    setClosing(true);
    setCloseError(null);
    try {
      const closed = await closeDiagnosisUnresolved(accessToken, sessionId);
      if (isDiagnosisDeleted(sessionId)) return;
      setSession(closed);
      setMarkDoneFor(null);
      dismissFix();
      setToast('Diagnosis closed');
    } catch (error) {
      if (await noticeGone(error)) return;
      const { code, status } = errorParts(error);
      setCloseError(chatErrorMessage(code, status));
    } finally {
      closingRef.current = false;
      setClosing(false);
    }
  }

  const screenOptions = <Stack.Screen options={{ title, headerShown: false }} />;

  if (gone) {
    return (
      <View className="flex-1 bg-auth-background">
        <Stack.Screen options={{ title: 'Diagnosis', headerShown: false }} />
        <ChatHeader title="Diagnosis" />
        <DiagnosisUnavailable onBack={() => router.dismissTo('/diagnoses' as Href)} />
      </View>
    );
  }

  if (loadState === 'loading') {
    return (
      <View className="flex-1 bg-auth-background">
        {screenOptions}
        <ChatHeader title={title} />
        <View className="flex-1 items-center justify-center">
          <ActivityIndicator color={authColors.brand} accessibilityLabel="Opening your diagnosis" />
        </View>
      </View>
    );
  }

  if (loadState === 'error' || !session) {
    return (
      <View className="flex-1 bg-auth-background">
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
  // The row under the newest answer; it is gone once the user writes again.
  const actionId = open && !sending && firstReply !== 'pending' ? actionTargetId(messages) : null;
  const reportOpen = reportFor !== null && reportFor === actionId;
  const markDoneOpen = markDoneFor !== null && markDoneFor === actionId;
  const showFixCard = fix.card !== null && !sending;
  const counts = recapCounts(messages);

  /** While dictating, Send only stops listening so the text can be reviewed. */
  function pressSend(): void {
    if (voice.status !== 'idle') {
      voice.stop();
      return;
    }
    voice.clearError();
    if (photo) void sendPhoto();
    else void send();
  }

  function pressMic(): void {
    if (voice.status === 'idle') void voice.start();
    else voice.stop();
  }

  /** The shortcuts under the newest answer: ask for the sticker, or confirm what was read. */
  function quickReplies(message: DiagnosisMessage): QuickReply[] {
    if (!canSend || photo) return [];
    const read = photoReadView(message);
    if (read) {
      return read.model
        ? [
            {
              key: 'use',
              label: 'Yes, use it',
              solid: true,
              icon: 'check',
              onPress: () => void send(modelConfirmationText(read.model as string)),
            },
            { key: 'edit', label: 'Edit', icon: 'edit', onPress: () => setDraft(modelEditDraft(read.model)) },
          ]
        : [
            {
              key: 'again',
              label: 'Try another photo',
              solid: true,
              attach: true,
              onPress: () => {
                setTrayOpen(true);
                void pickPhoto('camera');
              },
            },
            { key: 'none', label: "I can't find it", onPress: () => void send(NO_MODEL_TEXT) },
          ];
    }
    if (assistantDetails(message).outcome === 'NEEDS_MODEL_NUMBER') {
      return [
        {
          key: 'add',
          label: 'Add sticker photo',
          solid: true,
          attach: true,
          onPress: () => {
            setTrayOpen(true);
            void pickPhoto('camera');
          },
        },
        { key: 'none', label: "I can't find it", onPress: () => void send(NO_MODEL_TEXT) },
      ];
    }
    return [];
  }

  /** What follows the newest answer: shortcuts, the action row, then the report or Mark done card. */
  function renderAnswerExtras(message: DiagnosisMessage) {
    const replies = quickReplies(message);
    return (
      <View className="gap-[16px] pt-[16px]">
        {replies.length > 0 ? <QuickReplies replies={replies} /> : null}
        <MessageActions
          reported={reportedIds.has(message.id)}
          markDoneOpen={markDoneOpen || showFixCard}
          disabled={fix.composerLocked || closing}
          onReport={() => {
            setMarkDoneFor(null);
            setReportError(null);
            setReportFor((current) => (current === message.id ? null : message.id));
          }}
          onCopy={() => void copyAnswer(message)}
          onMarkDone={() => {
            setReportFor(null);
            setCloseError(null);
            if (showFixCard) dismissFix();
            else setMarkDoneFor((current) => (current === message.id ? null : message.id));
          }}
        />
        {reportOpen ? (
          <ReportCard
            sending={reportSending}
            error={reportError}
            onSubmit={(report) => void submitReport(message.id, report)}
            onCancel={() => {
              setReportFor(null);
              setReportError(null);
            }}
          />
        ) : null}
        {markDoneOpen || showFixCard ? (
          <FixConfirmationCard
            mode={fix.card ?? 'ask'}
            needsPart={session?.verdict === 'NEEDS_PART'}
            canClaimFixed={session?.verdict !== 'TECHNICIAN_REQUIRED'}
            closing={closing}
            closeError={closeError}
            onConfirm={() => {
              // A waiting confirmation goes through the backend's challenge; otherwise
              // the user says so and the backend decides whether to issue one.
              if (fixState.status === 'offered' || fixState.status === 'failed') void confirmFix();
              else {
                setMarkDoneFor(null);
                void send(FIXED_CLAIM_TEXT);
              }
            }}
            onClose={() => void closeUnresolved()}
            onKeepChatting={() => {
              setMarkDoneFor(null);
              setCloseError(null);
              dismissFix();
            }}
          />
        ) : null}
      </View>
    );
  }

  const firstDay = messages[0] ? dayLabel(messages[0].createdAt, now) : null;

  const footer = (
    <View className="gap-[16px] pt-[16px]">
      {firstReply === 'pending' ? <Working label="Fix-It is looking into your problem…" /> : null}
      {firstReply === 'failed' && awaitingFirstReply ? (
        <View className="gap-3">
          <ChatErrorNotice message={firstReplyError ?? 'The assistant could not answer right now.'} />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Try again"
            onPress={() => void generateFirstReply()}
            className="min-h-[44px] flex-row items-center justify-center gap-[8px] rounded-[14px] border-[1.5px] border-chat-field-border bg-auth-surface"
            style={({ pressed }) => (pressed ? { opacity: 0.7 } : undefined)}
          >
            <ChatIcon name="refresh" size={18} color={authColors.brand} />
            <Text className="font-manrope-bold text-[13px] leading-[18px] text-auth-brand">Try again</Text>
          </Pressable>
        </View>
      ) : null}
      {sending ? <Working label={photo ? 'Fix-It is reading your photo…' : 'Fix-It is thinking…'} /> : null}
      {!open && session.status === 'COMPLETED' ? (
        <ClosedRecap fixed={session.verdict === 'FIXED'} counts={counts} when={formatMessageTime(session.updatedAt, now)} />
      ) : null}
    </View>
  );

  return (
    <View className="flex-1 bg-auth-background" style={{ paddingLeft: insets.left, paddingRight: insets.right }}>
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
      <View ref={containerRef} className="flex-1" onLayout={measureOffset} collapsable={false}>
      <KeyboardAvoider ios={Platform.OS === 'ios'} offset={offset} overlap={keyboardOverlap}>
        {session.verdict === 'TECHNICIAN_REQUIRED' ? (
          <TechnicianRequiredBanner open={isTechnicianRequired(session)} />
        ) : null}
        <FlatList
          ref={listRef}
          className="flex-1"
          data={messages}
          extraData={[now, actionId, reportOpen, markDoneOpen, showFixCard, reportedIds, closing, closeError, reportSending, reportError, photo, canSend, draft === '', fixState.status]}
          keyExtractor={(message) => message.id}
          renderItem={({ item, index }) => {
            const grouped = isGroupedWithPrevious(messages, index);
            const previous = index > 0 ? messages[index - 1] : undefined;
            return (
              <View className={index === 0 ? '' : grouped ? 'pt-[6px]' : 'pt-[16px]'}>
                <ChatMessage
                  message={item}
                  grouped={grouped}
                  intake={index === 0}
                  photoSourceUri={previous ? photoThumbnailUri(previous) : null}
                  timestamp={formatMessageTime(item.createdAt, now)}
                />
                {item.id === actionId ? renderAnswerExtras(item) : null}
              </View>
            );
          }}
          contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 16, paddingBottom: 24 }}
          ListHeaderComponent={
            firstDay ? (
              <View className="mb-[16px] self-center rounded-full border border-auth-border bg-auth-surface px-[10px] py-[4px]">
                <Text className="font-manrope-bold text-[11px] leading-[15px] text-auth-text-muted">{firstDay}</Text>
              </View>
            ) : undefined
          }
          ListFooterComponent={footer}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
          onContentSizeChange={() => listRef.current?.scrollToEnd({ animated: true })}
        />

        {open ? (
          <View className={fix.composerLocked ? 'opacity-50' : ''} onLayout={(event) => setComposerHeight(event.nativeEvent.layout.height)}>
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
                    : 'Message Fix-It…'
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
              paddingBottom={keyboardVisible ? 8 : Math.max(insets.bottom, 12) + 18}
              trayOpen={trayOpen}
              onToggleTray={() => (trayOpen ? closeTray() : setTrayOpen(true))}
              photo={photo}
              photoError={photoError}
              onPickCamera={() => void pickPhoto('camera')}
              onPickGallery={() => void pickPhoto('gallery')}
              onRemovePhoto={() => {
                setPhoto(null);
                pendingPhoto.current = null;
              }}
            />
          </View>
        ) : (
          <View
            className="border-t border-auth-border bg-auth-surface px-[16px] pt-[14px]"
            style={{ paddingBottom: Math.max(insets.bottom, 16) + 14 }}
          >
            <View className="flex-row items-center justify-center gap-[6px]">
              <ChatIcon name="finish" size={18} color={session.verdict === 'FIXED' ? authColors.success : authColors.textSecondary} />
              <Text className="shrink text-center font-manrope-semibold text-[13px] leading-[18px] text-auth-text-secondary">
                {session.verdict === 'FIXED' ? 'Marked as fixed. This chat is closed.' : 'This diagnosis is closed.'}
              </Text>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Start a new diagnosis"
              onPress={() => router.push('/diagnose/new' as Href)}
              className="mt-[10px] min-h-[48px] items-center justify-center rounded-[16px] bg-auth-brand"
              style={({ pressed }) => [authShadows.cta, pressed ? { opacity: 0.85 } : null]}
            >
              <Text className="font-manrope-bold text-[15px] leading-[20px] text-on-brand">Start a new diagnosis</Text>
            </Pressable>
          </View>
        )}
      </KeyboardAvoider>
      </View>
      {toast ? <ChatToast message={toast} bottom={(open ? composerHeight : 120) + 12} /> : null}
      <DiagnosisDeletion controller={deletion} replying={sending || firstReply === 'pending'} />
      {finishedOpen ? (
        <>
          <StatusBar style="light" />
          <FinishedScreen
            kindLabel={KIND_LABEL[applianceKind]}
            artKind={applianceKind as ApplianceArtKind}
            brand={title}
            meta={[modelNumber, session.errorCode ? `Error ${session.errorCode}` : null].filter(Boolean).join(' · ')}
            counts={counts}
            onClose={leave}
            onHome={() => router.replace('/' as Href)}
            onViewConversation={() => setFinishedOpen(false)}
          />
        </>
      ) : null}
    </View>
  );
}

/** "Today", or the short date, for the chip above the first message. */
function dayLabel(value: string, now: number): string {
  return new Date(value).toDateString() === new Date(now).toDateString() ? 'Today' : formatSessionDate(value);
}

/** The assistant is working on a reply. */
function Working({ label }: { label: string }) {
  return (
    <View className="flex-row items-center gap-[8px]" accessibilityLiveRegion="polite">
      <AppIconImage size={28} radius={9} />
      <Text className="shrink font-manrope-semibold text-[13px] leading-[18px] text-auth-text-secondary">{label}</Text>
      <ActivityIndicator size="small" color={authColors.brand} />
    </View>
  );
}
