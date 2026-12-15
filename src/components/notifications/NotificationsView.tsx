import type { ReactNode } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeOutRight, LinearTransition, ReduceMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { AuthBackdrop } from '@/components/auth/AuthBackdrop';
import { AuthIcon } from '@/components/auth/AuthIcon';
import { FocusedStatusBar } from '@/components/auth/FocusedStatusBar';
import { homeBlueShadows, authColors } from '@/constants/theme';
import { BellSolid, SwingingBell } from '@/components/notifications/BellSolid';
import { CaughtUp } from '@/components/notifications/CaughtUp';
import { NotificationCard } from '@/components/notifications/NotificationCard';
import { getNotificationHero, type NotificationItem, type NotificationList } from '@/lib/notifications';

const CARD_EXIT = FadeOutRight.duration(220).reduceMotion(ReduceMotion.System);
const CARD_LAYOUT = LinearTransition.duration(220).reduceMotion(ReduceMotion.System);
const CARD_GAP = { marginBottom: 10 } as const;

interface Props {
  list: NotificationList;
  loading: boolean;
  error: string | null;
  onBack: () => void;
  onMarkAllRead: () => void;
  onOpen: (item: NotificationItem) => void;
  onRetry: () => void;
}

/**
 * The Notifications screen (approved mockup `notifications-screen.html`): a blue
 * header with the bell and a count, then Needs attention, Unfinished diagnoses
 * and Earlier, or the "all caught up" state. Data and handlers come from the route.
 */
export function NotificationsView({ list, loading, error, onBack, onMarkAllRead, onOpen, onRetry }: Props) {
  const insets = useSafeAreaInsets();
  const empty = list.items.length === 0;
  const hero = loading
    ? { title: 'Checking…', subtitle: 'Looking at your diagnoses' }
    : error
      ? { title: 'Couldn’t check', subtitle: 'Your diagnoses did not load' }
      : getNotificationHero(list);

  return (
    <View className="flex-1 bg-auth-background">
      <FocusedStatusBar />
      <ScrollView
        bounces={false}
        overScrollMode="never"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: 40 + insets.bottom }}
      >
        {/* .nb-top: 56dp below the status bar, 52dp above the sheet. */}
        <View className="overflow-hidden px-[24px] pb-[52px]" style={{ paddingTop: insets.top + 9 }}>
          <AuthBackdrop glowAt={0.1} glowX={0.85} glowRadius={[224, 154]} glowOpacity={0.5} midStop={0.45} fadeAt={1} />

          <View className="flex-row items-center gap-[10px] pt-[8px]">
            <GlassButton accessibilityLabel="Go back" onPress={onBack}>
              <AuthIcon name="back" color={authColors.onBrand} size={24} />
            </GlassButton>
            <Text
              accessibilityRole="header"
              className="min-w-0 flex-1 font-manrope-bold text-[20px] leading-[27px] tracking-[-0.4px] text-on-brand"
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.8}
            >
              Notifications
            </Text>
            {list.unreadCount > 0 ? (
              <GlassButton
                accessibilityLabel="Mark all notifications as read"
                onPress={onMarkAllRead}
                wide
              >
                <AuthIcon name="check" color={authColors.onBrand} size={16} strokeWidth={2.2} />
                <Text className="font-manrope-bold text-[12px] leading-[17px] text-on-brand" numberOfLines={1}>
                  Mark all read
                </Text>
              </GlassButton>
            ) : null}
          </View>

          <View className="mt-[18px] flex-row items-center gap-[14px]">
            <View className="h-[64px] w-[56px] items-center justify-center">
              {loading || error || empty ? (
                <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
                  <BellSolid size={40} />
                </View>
              ) : (
                <SwingingBell showDot={list.unreadCount > 0} />
              )}
            </View>
            <View className="min-w-0 flex-1">
              <Text className="font-manrope-bold text-[22px] leading-[26px] tracking-[-0.44px] text-on-brand">
                {hero.title}
              </Text>
              <Text className="mt-[4px] font-manrope-semibold text-[13px] leading-[18px] text-on-brand/90">
                {hero.subtitle}
              </Text>
            </View>
          </View>
        </View>

        <View className="-mt-[28px] rounded-t-[28px] bg-auth-background px-[20px] pb-[24px] pt-[18px]">
          {loading ? <StatusCard loading title="Checking your diagnoses…" /> : null}
          {!loading && error ? (
            <StatusCard title="Couldn’t load your notifications" body={error} onRetry={onRetry} />
          ) : null}
          {!loading && !error && empty ? <CaughtUp /> : null}

          {!loading && !error && !empty ? (
            <>
              <Section title="NEEDS ATTENTION" count={list.attention.length} items={list.attention} onOpen={onOpen} />
              <Section title="UNFINISHED DIAGNOSES" count={list.unfinished.length} items={list.unfinished} onOpen={onOpen} />
              <Section title="EARLIER" items={list.earlier} onOpen={onOpen} />
              <Text className="mx-[4px] mt-[20px] text-center font-manrope-semibold text-[12px] leading-[18px] text-auth-text-muted">
                Notifications come from your diagnoses. Safety alerts stay until the diagnosis is closed.
              </Text>
            </>
          ) : null}
        </View>
      </ScrollView>

      {/* The mockup's status bar fade, so scrolled cards never sit under the clock. */}
      <View pointerEvents="none" className="absolute left-[0px] right-[0px] top-[0px]" style={{ height: insets.top + 7 }}>
        <Svg width="100%" height="100%" style={StyleSheet.absoluteFill} preserveAspectRatio="none">
          <Defs>
            <LinearGradient id="notifyStatusFade" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0.75" stopColor={authColors.brandLight} stopOpacity={1} />
              <Stop offset="1" stopColor={authColors.brandLight} stopOpacity={0} />
            </LinearGradient>
          </Defs>
          <Rect width="100%" height="100%" fill="url(#notifyStatusFade)" />
        </Svg>
      </View>
    </View>
  );
}

function Section({
  title,
  count,
  items,
  onOpen,
}: {
  title: string;
  count?: number;
  items: NotificationItem[];
  onOpen: (item: NotificationItem) => void;
}) {
  if (items.length === 0) return null;
  return (
    <>
      <View className="mb-[10px] mt-[18px] flex-row items-center justify-between">
        <Text accessibilityRole="header" className="font-manrope-bold text-[11px] leading-[14px] tracking-[0.88px] text-auth-text-muted">
          {title}
        </Text>
        {count !== undefined ? (
          <Text className="font-manrope-bold text-[11px] leading-[14px] text-auth-text-muted">{count}</Text>
        ) : null}
      </View>
      <View>
        {items.map((item) => (
          // Animated wrapper carries only layout/exit; the gap is its bottom margin so a
          // removed card closes its space smoothly. UI-thread, static under reduced motion.
          <Animated.View key={item.key} exiting={CARD_EXIT} layout={CARD_LAYOUT} style={CARD_GAP}>
            <NotificationCard item={item} onPress={onOpen} />
          </Animated.View>
        ))}
      </View>
    </>
  );
}

/** Frosted 44dp button on the blue header (mockup `.gl`); `wide` is the text variant (`.gl.txt`). */
function GlassButton({
  children,
  onPress,
  accessibilityLabel,
  wide,
}: {
  children: ReactNode;
  onPress: () => void;
  accessibilityLabel: string;
  wide?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      className={`h-[44px] shrink-0 flex-row items-center justify-center gap-[4px] rounded-[14px] border border-notify-glass-border bg-notify-glass ${
        wide ? 'px-[10px]' : 'w-[44px]'
      }`}
      style={({ pressed }) => (pressed ? { opacity: 0.7 } : undefined)}
    >
      {children}
    </Pressable>
  );
}

/** Loading and error card in the list's slot (not in the mockup; same card family as Home). */
function StatusCard({
  title,
  body,
  loading,
  onRetry,
}: {
  title: string;
  body?: string;
  loading?: boolean;
  onRetry?: () => void;
}) {
  return (
    <View className="mt-[18px] gap-[12px] rounded-[24px] bg-auth-surface p-[20px]" style={homeBlueShadows.card}>
      <View className="flex-row items-center gap-[12px]">
        {loading ? <ActivityIndicator size="small" color={authColors.brand} /> : null}
        <Text className="min-w-0 flex-1 font-manrope-bold text-[15px] leading-[20px] text-auth-text">{title}</Text>
      </View>
      {body ? (
        <Text className="font-manrope-medium text-[13px] leading-[18px] text-auth-text-secondary" numberOfLines={2}>
          {body}
        </Text>
      ) : null}
      {onRetry ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Retry loading notifications"
          onPress={onRetry}
          hitSlop={8}
          className="min-h-[44px] self-start justify-center"
          style={({ pressed }) => (pressed ? { opacity: 0.6 } : undefined)}
        >
          <Text className="font-manrope-bold text-[14px] text-auth-brand">Retry</Text>
        </Pressable>
      ) : null}
    </View>
  );
}
