import { Pressable, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ChatIcon } from '@/components/diagnosis/ChatIcon';
import { DiagnosisMoreButton } from '@/components/diagnosis/DiagnosisMoreButton';
import { authColors } from '@/constants/theme';
import { SESSION_STATE_LABEL, type SessionStateKey } from '@/lib/appliance-diagnoses';
import type { Rect } from '@/lib/diagnosis-deletion';

interface Props {
  title: string;
  /** "Model · Error code"; empty when neither is known. */
  meta?: string;
  state?: SessionStateKey;
  /** Shows ⋮ (delete) once the session is loaded. */
  onMore?: (anchor: Rect) => void;
  menuOpen?: boolean;
}

/** Mockup `.state` pill: fill and text per session state. */
const STATE_STYLE: Record<SessionStateKey, { pill: string; dot: string; text: string; mark?: string }> = {
  progress: { pill: 'bg-auth-brand-soft', dot: 'bg-auth-brand', text: 'text-auth-brand-pressed' },
  fixed: { pill: 'bg-auth-success-soft', dot: 'bg-auth-success', text: 'text-auth-success', mark: '✓ ' },
  completed: { pill: 'bg-auth-success-soft', dot: 'bg-auth-success', text: 'text-auth-success', mark: '✓ ' },
  part: { pill: 'bg-auth-warning-soft', dot: 'bg-auth-warning', text: 'text-auth-warning' },
  technician: { pill: 'bg-auth-error-soft', dot: 'bg-auth-error', text: 'text-auth-error' },
  unresolved: { pill: 'bg-auth-border', dot: 'bg-auth-neutral', text: 'text-auth-text-secondary' },
  abandoned: { pill: 'bg-auth-border', dot: 'bg-auth-neutral', text: 'text-auth-text-secondary' },
};

/** Chat app bar (mockup `.c-head`): white, 44dp square buttons, title and a state pill. */
export function ChatHeader({ title, meta, state, onMore, menuOpen }: Props) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const style = state ? STATE_STYLE[state] : null;

  return (
    <View className="border-b border-auth-border bg-auth-surface" style={{ paddingTop: insets.top }}>
      <View className="flex-row items-center gap-[10px] px-[16px] pb-[12px] pt-[8px]">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Go back"
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
          className="h-[44px] w-[44px] items-center justify-center rounded-[14px] border border-auth-border bg-auth-surface"
          style={({ pressed }) => (pressed ? { opacity: 0.7 } : undefined)}
        >
          <ChatIcon name="back" color={authColors.textPrimary} />
        </Pressable>
        <View className="min-w-0 flex-1">
          <Text
            accessibilityRole="header"
            numberOfLines={1}
            className="font-manrope-bold text-[17px] leading-[22px] tracking-[-0.17px] text-auth-text"
          >
            {title}
          </Text>
          {style || meta ? (
            <View className="mt-[3px] flex-row items-center gap-[6px] overflow-hidden">
              {state && style ? (
                <View className={`h-[22px] flex-row items-center gap-[5px] rounded-full px-[8px] ${style.pill}`}>
                  {style.mark ? null : <View className={`h-[6px] w-[6px] rounded-full ${style.dot}`} />}
                  <Text
                    numberOfLines={1}
                    className={`font-manrope-bold text-[10.5px] uppercase leading-[14px] tracking-[0.42px] ${style.text}`}
                  >
                    {style.mark}
                    {SESSION_STATE_LABEL[state]}
                  </Text>
                </View>
              ) : null}
              {meta ? (
                <Text
                  numberOfLines={1}
                  className="min-w-0 shrink font-manrope-semibold text-[12px] leading-[16px] text-auth-text-muted"
                >
                  {meta}
                </Text>
              ) : null}
            </View>
          ) : null}
        </View>
        {onMore ? (
          <DiagnosisMoreButton accessibilityLabel="Diagnosis options" active={menuOpen} variant="header" onPress={onMore} />
        ) : (
          <View className="h-[44px] w-[44px]" />
        )}
      </View>
    </View>
  );
}
