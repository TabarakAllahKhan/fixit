import { Text, View } from 'react-native';
import { SESSION_STATE_LABEL, type SessionStateKey } from '@/lib/appliance-diagnoses';

/** Pill, dot and label classes per state (Penpot "Appliance" status pills; WCAG AA pairs). */
const STYLES: Record<SessionStateKey, { pill: string; dot: string; text: string }> = {
  completed: { pill: 'bg-success', dot: 'bg-surface', text: 'text-on-brand' },
  fixed: { pill: 'bg-success', dot: 'bg-surface', text: 'text-on-brand' },
  technician: { pill: 'bg-error-soft', dot: 'bg-error-strong', text: 'text-error-strong' },
  part: { pill: 'bg-warning-soft', dot: 'bg-warning', text: 'text-primary' },
  unresolved: { pill: 'bg-border', dot: 'bg-secondary', text: 'text-primary' },
  abandoned: { pill: 'bg-border', dot: 'bg-secondary', text: 'text-primary' },
  progress: { pill: 'bg-brand-soft', dot: 'bg-brand', text: 'text-brand' },
};

/** `uppercase` is the chat header's tighter variant (Penpot "Diagnosis Chat"). */
export function SessionStatePill({ state, uppercase = false }: { state: SessionStateKey; uppercase?: boolean }) {
  const style = STYLES[state];
  return (
    <View
      className={`flex-row items-center gap-1.5 self-start rounded-pill ${
        uppercase ? 'px-2 py-0.5' : 'py-1 pl-2 pr-2.5'
      } ${style.pill}`}
    >
      <View className={`h-1.5 w-1.5 rounded-pill ${style.dot}`} />
      <Text className={`font-manrope-bold text-status ${uppercase ? 'uppercase' : ''} ${style.text}`} numberOfLines={1}>
        {SESSION_STATE_LABEL[state]}
      </Text>
    </View>
  );
}
