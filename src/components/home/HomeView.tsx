import { ScrollView, View } from 'react-native';
import type { SharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { ApplianceArtKind } from '@/components/auth/ApplianceArt';
import { FocusedStatusBar } from '@/components/auth/FocusedStatusBar';
import { HomeActiveCard } from '@/components/home/HomeActiveCard';
import { HomePromiseCard } from '@/components/home/HomePromiseCard';
import { HomeStatsRow } from '@/components/home/HomeStatsRow';
import { HomeTop } from '@/components/home/HomeTop';
import { useTabDockSpace } from '@/hooks/useTabDockSpace';
import type { HomeStats } from '@/lib/home-stats';
import type { DiagnosisSummary } from '@/types/home';

interface Props {
  greeting: string;
  stats: HomeStats | null;
  session: DiagnosisSummary | null;
  artKind: ApplianceArtKind;
  loading: boolean;
  error: string | null;
  breath: SharedValue<number>;
  /** Unread notifications for the bell. */
  unreadCount: number;
  onDiagnose: () => void;
  onOpenNotifications: () => void;
  onResume: (id: string) => void;
  onRetry: () => void;
}

/** The blue Home layout (approved mockup `home-combined.html`); data and handlers come from the route. */
export function HomeView({
  greeting,
  stats,
  session,
  artKind,
  loading,
  error,
  breath,
  unreadCount,
  onDiagnose,
  onOpenNotifications,
  onResume,
  onRetry,
}: Props) {
  const insets = useSafeAreaInsets();
  const dockSpace = useTabDockSpace();

  return (
    <View className="flex-1 bg-auth-background">
      <FocusedStatusBar />
      <ScrollView
        bounces={false}
        overScrollMode="never"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: dockSpace }}
      >
        <HomeTop
          topInset={insets.top + 9}
          greeting={greeting}
          unreadCount={unreadCount}
          onDiagnose={onDiagnose}
          onOpenNotifications={onOpenNotifications}
        />
        <View className="-mt-[32px] rounded-t-[32px] bg-auth-background p-[24px]">
          <HomeStatsRow stats={stats} />
          <HomeActiveCard
            session={session}
            artKind={artKind}
            loading={loading}
            error={error}
            breath={breath}
            onResume={onResume}
            onRetry={onRetry}
          />
          <HomePromiseCard />
        </View>
      </ScrollView>
    </View>
  );
}
