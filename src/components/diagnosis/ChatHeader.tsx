import { Pressable, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SessionStatePill } from '@/components/appliances/SessionStatePill';
import { DiagnosisMoreButton } from '@/components/diagnosis/DiagnosisMoreButton';
import { colors } from '@/constants/theme';
import type { SessionStateKey } from '@/lib/appliance-diagnoses';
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

/** Compact chat app bar (Penpot "Diagnosis Chat"). */
export function ChatHeader({ title, meta, state, onMore, menuOpen }: Props) {
  const router = useRouter();
  const insets = useSafeAreaInsets();

  return (
    <View className="border-b border-border bg-surface" style={{ paddingTop: insets.top }}>
      <View className="min-h-16 flex-row items-center gap-3 px-4 py-2">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Go back"
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
          className="h-11 w-11 items-center justify-center rounded-pill border border-border bg-surface"
          style={({ pressed }) => (pressed ? { opacity: 0.7 } : undefined)}
        >
          <Ionicons name="chevron-back" size={22} color={colors.textPrimary} />
        </Pressable>
        <View className="min-w-0 flex-1 gap-1">
          <Text accessibilityRole="header" numberOfLines={1} className="font-manrope-bold text-section-title text-primary">
            {title}
          </Text>
          {state || meta ? (
            <View className="flex-row items-center gap-2">
              {state ? <SessionStatePill state={state} uppercase /> : null}
              {meta ? (
                <Text numberOfLines={1} className="min-w-0 flex-1 font-manrope-medium text-caption text-secondary">
                  {meta}
                </Text>
              ) : null}
            </View>
          ) : null}
        </View>
        {onMore ? (
          <DiagnosisMoreButton accessibilityLabel="Diagnosis options" active={menuOpen} onPress={onMore} />
        ) : null}
      </View>
    </View>
  );
}
