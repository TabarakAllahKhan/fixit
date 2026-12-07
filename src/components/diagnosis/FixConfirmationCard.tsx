import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { colors } from '@/constants/theme';
import type { ConfirmationCard } from '@/lib/diagnosis-completion';

const TITLE: Record<ConfirmationCard, string> = {
  offer: 'Is the problem fixed?',
  busy: 'Is the problem fixed?',
  auto: 'Marking this diagnosis as fixed',
  failed: 'Not marked as fixed yet',
  refused: 'That confirmation has expired',
};

const OFFER_BODY = 'Confirming closes this diagnosis and marks it as fixed.';

const BODY: Record<ConfirmationCard, string | null> = {
  offer: OFFER_BODY,
  busy: OFFER_BODY,
  auto: null,
  failed: 'Your diagnosis is still in progress. Check your connection and try again.',
  refused: 'Your diagnosis is still open. If the problem is solved, tell Fix-It again.',
};

interface Props {
  card: ConfirmationCard;
  needsPart: boolean;
  /** "Yes, it's fixed" and "Try again". */
  onConfirm: () => void;
  /** "Not yet": hides the card only. */
  onDismiss: () => void;
}

/** Fix confirmation, under the last reply (Penpot "Diagnosis Chat" 06–06e, 06g). */
export function FixConfirmationCard({ card, needsPart, onConfirm, onDismiss }: Props) {
  const failed = card === 'failed';
  const asking = card === 'offer' || card === 'busy';
  const body = asking && needsPart ? `${OFFER_BODY} The part will no longer show as needed.` : BODY[card];

  return (
    <View
      accessibilityLiveRegion="polite"
      className={`gap-2 rounded-card border p-4 ${failed ? 'border-error bg-error-soft' : 'border-border bg-surface'}`}
    >
      <Text
        accessibilityRole="header"
        className={`font-manrope-bold text-card-title ${failed ? 'text-error-strong' : 'text-primary'}`}
      >
        {TITLE[card]}
      </Text>
      {body ? <Text className="font-manrope-medium text-body-sm text-primary">{body}</Text> : null}

      {card === 'auto' ? (
        <View className="min-h-6 flex-row items-center gap-2">
          <ActivityIndicator size="small" color={colors.brand} />
          <Text className="font-manrope-medium text-body-sm text-primary">Saving…</Text>
        </View>
      ) : null}

      {asking ? (
        <View className="gap-2">
          {card === 'busy' ? (
            <View
              accessibilityRole="button"
              accessibilityLabel="Confirming"
              accessibilityState={{ disabled: true, busy: true }}
              className="h-11 flex-row items-center justify-center gap-2 rounded-pill bg-brand-soft"
            >
              <ActivityIndicator size="small" color={colors.brand} />
              <Text className="font-manrope-bold text-body text-brand">Confirming…</Text>
            </View>
          ) : (
            <CardButton label="Yes, it's fixed" primary onPress={onConfirm} />
          )}
          <CardButton label="Not yet" disabled={card === 'busy'} onPress={onDismiss} />
        </View>
      ) : null}

      {failed ? <CardButton label="Try again" onPress={onConfirm} /> : null}
    </View>
  );
}

function CardButton({
  label,
  primary = false,
  disabled = false,
  onPress,
}: {
  label: string;
  primary?: boolean;
  disabled?: boolean;
  onPress: () => void;
}) {
  return (
    // Base styles come from className; `style` carries only the pressed state.
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      className={`h-11 items-center justify-center rounded-pill ${
        primary ? 'bg-brand' : 'border border-border-input bg-surface'
      } ${disabled ? 'opacity-50' : ''}`}
      style={({ pressed }) => (pressed ? { opacity: 0.7 } : undefined)}
    >
      <Text className={`font-manrope-bold text-body ${primary ? 'text-on-brand' : 'text-brand'}`}>{label}</Text>
    </Pressable>
  );
}
