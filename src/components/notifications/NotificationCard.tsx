import { StyleSheet, Text, View } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { ApplianceArt } from '@/components/auth/ApplianceArt';
import { AuthIcon } from '@/components/auth/AuthIcon';
import { PressableScale } from '@/components/home/motion';
import { authColors, homeBlueShadows, notificationColors, notificationShadows } from '@/constants/theme';
import type { NotificationItem } from '@/lib/notifications';

interface Props {
  item: NotificationItem;
  onPress: (item: NotificationItem) => void;
}

const SAFETY_LINE = 'Stop using it and unplug it until a qualified technician has checked it.';

/**
 * One notification card (mockup `.nt`): appliance picture with a status badge,
 * kind and time, title, detail, the safety line for an open technician alert and
 * the action button while the card is unread. The whole card opens the diagnosis.
 */
export function NotificationCard({ item, onPress }: Props) {
  const tech = item.kind === 'tech';
  const read = !item.unread;
  const kindLabel = tech ? 'TECHNICIAN REQUIRED' : 'UNFINISHED DIAGNOSIS';
  const actionLabel = tech ? 'View diagnosis' : 'Continue chat';

  // `.nt.read` comes after `.nt.tech` in the mockup, so a read card is always the pale fill.
  const surface = read ? 'bg-notify-read-bg' : tech ? 'bg-notify-tech-bg' : 'bg-auth-surface';
  const border = tech ? 'border-notify-tech-border' : 'border-auth-border';

  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={`${kindLabel.toLowerCase()}, ${item.when}. ${item.title}. ${item.body}${item.unread ? '. New' : ''}`}
      accessibilityHint="Opens this diagnosis"
      onPress={() => onPress(item)}
      className={`relative flex-row gap-[12px] rounded-[20px] border p-[14px] ${surface} ${border}`}
      style={read ? undefined : homeBlueShadows.card}
    >
      <NotificationArt item={item} />

      <View className="min-w-0 flex-1">
        <View className="flex-row items-center gap-[6px]">
          <AuthIcon
            name={tech ? 'alert' : 'chat'}
            size={16}
            strokeWidth={2.2}
            color={tech ? authColors.error : authColors.brandPressed}
          />
          <Text
            className={`min-w-0 shrink font-manrope-bold text-[10.5px] leading-[14px] tracking-[0.63px] ${
              tech ? 'text-auth-error' : 'text-auth-brand-pressed'
            }`}
            numberOfLines={1}
          >
            {kindLabel}
          </Text>
          <Text
            className={`ml-auto shrink-0 pl-[4px] font-manrope-semibold text-[11px] leading-[15px] text-auth-text-muted ${
              item.unread ? 'mr-[14px]' : ''
            }`}
            numberOfLines={1}
          >
            {item.when}
          </Text>
        </View>

        <Text
          className={`mt-[4px] font-manrope-bold text-[15px] leading-[20px] tracking-[-0.15px] ${
            read ? 'text-auth-text-secondary' : 'text-auth-text'
          }`}
        >
          {item.title}
        </Text>
        <Text className="mt-[3px] font-manrope-medium text-[12.5px] leading-[18px] text-auth-text-secondary">
          {item.body}
        </Text>

        {tech && !item.closed ? (
          <View className="mt-[8px] flex-row items-start gap-[6px] rounded-[12px] border border-notify-tech-border bg-auth-surface px-[10px] py-[8px]">
            <View className="mt-[1px]">
              <AuthIcon name="shield" size={16} strokeWidth={2.2} color={authColors.error} />
            </View>
            <Text className="min-w-0 flex-1 font-manrope-bold text-[12px] leading-[17px] text-auth-error">
              {SAFETY_LINE}
            </Text>
          </View>
        ) : null}

        {item.unread ? (
          <View
            className={`mt-[10px] h-[36px] flex-row items-center gap-[6px] self-start rounded-[12px] px-[14px] ${
              tech ? 'bg-auth-error' : 'bg-auth-brand'
            }`}
            style={tech ? notificationShadows.actTech : notificationShadows.actLive}
          >
            <Text className="font-manrope-bold text-[13px] leading-[18px] text-on-brand">{actionLabel}</Text>
            <AuthIcon name="arrow" size={16} strokeWidth={2.2} color={authColors.onBrand} />
          </View>
        ) : null}
      </View>

      {item.unread ? <View className="absolute right-[14px] top-[16px] h-[8px] w-[8px] rounded-full bg-auth-brand" /> : null}
    </PressableScale>
  );
}

/** 52dp picture tile (160° gradient) with the round status badge hanging off its corner. */
function NotificationArt({ item }: { item: NotificationItem }) {
  const tech = item.kind === 'tech';
  return (
    <View className="h-[52px] w-[52px]">
      <View className="h-[52px] w-[52px] items-center justify-center overflow-hidden rounded-[16px]">
        <Svg width={52} height={52} style={StyleSheet.absoluteFill}>
          <Defs>
            {/* CSS linear-gradient(160deg) on a 52dp square, in bounding-box units. */}
            <LinearGradient id="notifyTile" x1="0.281" y1="-0.102" x2="0.719" y2="1.102">
              <Stop offset="0" stopColor={notificationColors.tileFrom} />
              <Stop offset="1" stopColor={notificationColors.tileTo} />
            </LinearGradient>
          </Defs>
          <Rect width={52} height={52} fill="url(#notifyTile)" />
        </Svg>
        {/* A View (not the bare Svg) so the art paints above the absolute gradient on web. */}
        <View>
          <ApplianceArt kind={item.artKind} size={44} />
        </View>
      </View>
      <View
        className={`absolute -bottom-[5px] -right-[5px] h-[22px] w-[22px] items-center justify-center rounded-full border-[3px] border-auth-surface ${
          tech ? 'bg-auth-error' : 'bg-auth-brand'
        }`}
      >
        <Text className="font-manrope-bold text-[11px] leading-[14px] text-on-brand">{tech ? '!' : '…'}</Text>
      </View>
    </View>
  );
}
