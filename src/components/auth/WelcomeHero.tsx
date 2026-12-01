import { Text, View } from 'react-native';
import { AuthLogoAnimation } from '@/components/auth/AuthLogoAnimation';

interface Props {
  /** Short viewports (≤ ~700dp tall) get a tighter card with an 80dp logo. */
  short: boolean;
}

/**
 * Welcome "diagnostic-card" (Penpot "Auth — 01 Welcome"): brand-soft card,
 * faint geometric rings centred on the logo, scan corners, lime accents and
 * the "AI appliance assistant" chip. Decoration is hidden from screen readers;
 * the logo keeps its own "Fix-It logo" label.
 */
export function WelcomeHero({ short }: Props) {
  return (
    <View
      className={`w-full items-center overflow-hidden rounded-sheet bg-brand-soft ${
        short ? 'gap-[16px] p-[24px]' : 'gap-[24px] p-[32px]'
      }`}
    >
      <View
        pointerEvents="none"
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        className="absolute inset-[0px] items-center"
      >
        <View
          className={`absolute h-[312px] w-[312px] rounded-full border border-brand/5 ${
            short ? '-top-[68px]' : '-top-[44px]'
          }`}
        />
        <View
          className={`absolute h-[272px] w-[272px] rounded-[80px] border border-brand/[0.08] ${
            short ? '-top-[48px]' : '-top-[24px]'
          }`}
        />
        <View
          className={`absolute h-[208px] w-[208px] rounded-[56px] border border-brand/[0.14] ${
            short ? '-top-[16px]' : 'top-[8px]'
          }`}
        />
        <View className="absolute left-[40px] top-[40px] h-[16px] w-[16px] rounded-[4px] bg-accent" />
        <View className="absolute bottom-[96px] right-[40px] h-[16px] w-[16px] rounded-[4px] bg-accent" />
      </View>

      <View className={`items-center justify-center ${short ? 'h-[128px] w-[128px]' : 'h-[160px] w-[160px]'}`}>
        <View
          pointerEvents="none"
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          className="absolute inset-[12px]"
        >
          <View className="absolute left-[0px] top-[0px] h-[20px] w-[20px] rounded-tl-[10px] border-l-[2.5px] border-t-[2.5px] border-brand" />
          <View className="absolute right-[0px] top-[0px] h-[20px] w-[20px] rounded-tr-[10px] border-r-[2.5px] border-t-[2.5px] border-brand" />
          <View className="absolute bottom-[0px] right-[0px] h-[20px] w-[20px] rounded-br-[10px] border-b-[2.5px] border-r-[2.5px] border-brand" />
          <View className="absolute bottom-[0px] left-[0px] h-[20px] w-[20px] rounded-bl-[10px] border-b-[2.5px] border-l-[2.5px] border-brand" />
        </View>
        <AuthLogoAnimation size={short ? 80 : 96} />
      </View>

      <View className="flex-row items-center gap-[8px] rounded-[16px] bg-accent px-[16px] py-[8px]">
        <View className="h-[8px] w-[8px] rounded-full bg-brand" />
        <Text className="font-manrope-semibold text-caption text-primary">AI appliance assistant</Text>
      </View>
    </View>
  );
}
