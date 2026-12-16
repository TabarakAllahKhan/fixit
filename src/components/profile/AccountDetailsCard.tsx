import { Text, View } from 'react-native';
import { ProfileIcon, type ProfileIconName } from '@/components/profile/ProfileIcon';
import { authColors, homeBlueShadows } from '@/constants/theme';

interface RowProps {
  icon: ProfileIconName;
  label: string;
  value: string;
  first?: boolean;
}

function DetailRow({ icon, label, value, first = false }: RowProps) {
  return (
    <View
      className={`min-h-[64px] flex-row items-center gap-[12px] px-[12px] py-[8px] ${
        first ? 'rounded-[18px]' : 'rounded-b-[18px] border-t border-auth-border'
      }`}
    >
      <View className="h-[44px] w-[44px] items-center justify-center rounded-[14px] bg-auth-brand-soft">
        <ProfileIcon name={icon} color={authColors.brand} />
      </View>
      <View className="min-w-0 flex-1">
        <Text className="font-manrope-semibold text-[12px] leading-[16px] text-auth-text-muted">{label}</Text>
        <Text numberOfLines={1} className="font-manrope-bold text-[15px] leading-[20px] text-auth-text">
          {value}
        </Text>
      </View>
    </View>
  );
}

export function AccountDetailsCard({ username, email }: { username: string; email: string }) {
  return (
    <View>
      <Text
        accessibilityRole="header"
        className="mb-[12px] font-manrope-bold text-[17px] leading-[23px] tracking-[-0.17px] text-auth-text"
      >
        Account details
      </Text>
      <View className="rounded-[24px] bg-auth-surface p-[8px]" style={homeBlueShadows.card}>
        <DetailRow first icon="user" label="Username" value={username} />
        <DetailRow icon="mail" label="Email" value={email} />
      </View>
    </View>
  );
}
