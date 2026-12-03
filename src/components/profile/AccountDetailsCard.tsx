import type { ComponentProps } from 'react';
import { Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { colors, shadows } from '@/constants/theme';

interface RowProps {
  icon: ComponentProps<typeof Ionicons>['name'];
  label: string;
  value: string;
}

function DetailRow({ icon, label, value }: RowProps) {
  return (
    <View className="min-h-[64px] flex-row items-center gap-4 py-2">
      <Ionicons name={icon} size={24} color={colors.brand} />
      <View className="min-w-0 flex-1">
        <Text className="font-manrope-medium text-caption text-secondary">{label}</Text>
        <Text className="font-manrope-semibold text-card-title text-primary" numberOfLines={1}>
          {value}
        </Text>
      </View>
    </View>
  );
}

export function AccountDetailsCard({ username, email }: { username: string; email: string }) {
  return (
    <View className="rounded-card border border-border bg-surface px-4 pb-1 pt-4" style={shadows.card}>
      <Text accessibilityRole="header" className="pb-2 font-manrope-bold text-section-title text-primary">
        Account details
      </Text>
      <DetailRow icon="person-outline" label="Username" value={username} />
      <View className="h-px bg-border" />
      <DetailRow icon="mail-outline" label="Email" value={email} />
    </View>
  );
}
