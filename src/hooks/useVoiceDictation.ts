import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Linking, Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo';
import { useFocusEffect } from 'expo-router';
import { createDictationCollector, dictationError, VOICE_UNAVAILABLE, type DictationError } from '@/lib/voice-dictation';

type SpeechModule = (typeof import('expo-speech-recognition'))['ExpoSpeechRecognitionModule'];

// Optional on purpose: importing `expo-speech-recognition` throws when the
// native module is missing (Expo Go, or a build made before it was installed),
// which would take the whole chat down with it.
const speech = requireOptionalNativeModule<SpeechModule>('ExpoSpeechRecognition');

const LANGUAGE = 'en-US';
/** If the engine never reports `end` after stop(), close the dictation anyway. */
const STOP_TIMEOUT_MS = 3000;
/** How long a notice with nothing to act on stays on screen. */
const NOTICE_MS = 5000;

export type DictationStatus = 'idle' | 'starting' | 'listening' | 'stopping';

interface Session {
  collector: ReturnType<typeof createDictationCollector>;
  /** `speech.start` was called, so engine events belong to this session. */
  engine: boolean;
  /** The engine reported `start`; an earlier `end` is a leftover and ignored. */
  started: boolean;
  onDevice: boolean;
}

/** Android only: use on-device recognition when the English model is installed. */
async function canRecognizeOnDevice(module: SpeechModule): Promise<boolean> {
  if (Platform.OS !== 'android') return false;
  try {
    if (!module.supportsOnDeviceRecognition()) return false;
    const { installedLocales } = await module.getSupportedLocales({});
    return installedLocales.some((locale) => locale.replace('_', '-').toLowerCase() === LANGUAGE.toLowerCase());
  } catch {
    return false;
  }
}

/**
 * Press-to-dictate speech recognition for one screen. `onTranscript` receives
 * each dictation's text exactly once; nothing is ever sent from here. Listening
 * stops when the screen blurs or unmounts, or the app goes to the background.
 */
export function useVoiceDictation(onTranscript: (transcript: string) => void) {
  const [status, setStatus] = useState<DictationStatus>('idle');
  const [partial, setPartial] = useState('');
  const [error, setError] = useState<DictationError | null>(null);

  const sessionRef = useRef<Session | null>(null);
  const stopTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  // Set after an on-device attempt fails, so the next tap uses the default service.
  const skipOnDevice = useRef(false);
  const onTranscriptRef = useRef(onTranscript);
  useEffect(() => {
    onTranscriptRef.current = onTranscript;
  }, [onTranscript]);

  /** Ends the current dictation, delivering whatever was heard. */
  const close = useCallback(() => {
    const session = sessionRef.current;
    if (!session) return;
    sessionRef.current = null;
    clearTimeout(stopTimer.current);
    session.collector.finish();
    setPartial('');
    setStatus('idle');
  }, []);

  /** Stops immediately (leaving the screen), keeping the words already heard. */
  const cancel = useCallback(() => {
    const session = sessionRef.current;
    if (!session) return;
    close();
    if (session.engine) speech?.abort();
  }, [close]);

  useEffect(() => {
    if (!speech) return;
    const current = () => (sessionRef.current?.engine ? sessionRef.current : null);
    const subscriptions = [
      speech.addListener('start', () => {
        const session = current();
        if (!session) return;
        session.started = true;
        setStatus((value) => (value === 'starting' ? 'listening' : value));
      }),
      speech.addListener('result', (event) => {
        const session = current();
        if (!session) return;
        setPartial(session.collector.result(event.results[0]?.transcript ?? '', event.isFinal));
      }),
      speech.addListener('nomatch', () => {
        const session = current();
        if (session && !session.collector.hasHeard()) setError(dictationError('no-speech'));
      }),
      speech.addListener('error', (event) => {
        const session = current();
        if (!session || (event.error === 'aborted' && !session.started)) return;
        if (session.onDevice && (event.error === 'language-not-supported' || event.error === 'service-not-allowed')) {
          skipOnDevice.current = true;
        }
        // Words already recognized are kept; a trailing "no speech" is not news.
        const quiet = session.collector.hasHeard() && (event.error === 'no-speech' || event.error === 'speech-timeout');
        close();
        if (!quiet) setError(dictationError(event.error));
      }),
      speech.addListener('end', () => {
        if (current()?.started) close();
      }),
    ];
    return () => subscriptions.forEach((subscription) => subscription.remove());
  }, [close]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      // A permission dialog also backgrounds the app, before the engine starts.
      if (state === 'background' && sessionRef.current?.engine) cancel();
      if (state === 'active' && speech) {
        // Back from Settings: drop the permission warning once access is granted.
        speech
          .getPermissionsAsync()
          .then(({ granted }) => {
            if (granted) setError((value) => (value?.canOpenSettings ? null : value));
          })
          .catch(() => undefined);
      }
    });
    return () => subscription.remove();
  }, [cancel]);

  useFocusEffect(useCallback(() => () => cancel(), [cancel]));

  useEffect(
    () => () => {
      clearTimeout(stopTimer.current);
      const session = sessionRef.current;
      sessionRef.current = null;
      if (session?.engine) speech?.abort();
    },
    [],
  );

  const start = useCallback(async () => {
    if (sessionRef.current) return;
    setError(null);
    if (!speech) {
      setError(VOICE_UNAVAILABLE);
      return;
    }
    const session: Session = {
      collector: createDictationCollector((transcript) => onTranscriptRef.current(transcript)),
      engine: false,
      started: false,
      onDevice: false,
    };
    sessionRef.current = session;
    setStatus('starting');
    const fail = (reason: DictationError | null) => {
      close();
      setError(reason);
    };
    try {
      if (!speech.isRecognitionAvailable()) return fail(VOICE_UNAVAILABLE);
      const permission = await speech.requestPermissionsAsync();
      if (sessionRef.current !== session) return;
      if (!permission.granted) return fail(dictationError('not-allowed'));
      session.onDevice = !skipOnDevice.current && (await canRecognizeOnDevice(speech));
      if (sessionRef.current !== session) return;
      session.engine = true;
      speech.start({
        lang: LANGUAGE,
        interimResults: true,
        continuous: false,
        maxAlternatives: 1,
        requiresOnDeviceRecognition: session.onDevice,
      });
    } catch {
      if (sessionRef.current === session) fail(dictationError('unknown'));
    }
  }, [close]);

  /** Finishes listening; the final text arrives through `onTranscript`. */
  const stop = useCallback(() => {
    const session = sessionRef.current;
    if (!session) return;
    // Still waiting on permission: nothing was recorded.
    if (!session.engine) {
      close();
      return;
    }
    setStatus('stopping');
    speech?.stop();
    clearTimeout(stopTimer.current);
    stopTimer.current = setTimeout(() => {
      if (sessionRef.current === session) cancel();
    }, STOP_TIMEOUT_MS);
  }, [cancel, close]);

  // Only the permission notice has an action, so only it stays.
  useEffect(() => {
    if (!error || error.canOpenSettings) return undefined;
    const timer = setTimeout(() => setError(null), NOTICE_MS);
    return () => clearTimeout(timer);
  }, [error]);

  const clearError = useCallback(() => setError(null), []);
  const openSettings = useCallback(() => {
    Linking.openSettings().catch(() => undefined);
  }, []);

  return { status, partial, error, available: speech !== null, start, stop, clearError, openSettings };
}
