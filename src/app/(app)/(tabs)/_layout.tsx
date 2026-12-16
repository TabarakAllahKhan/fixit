import { Tabs } from 'expo-router/js-tabs';
import { FloatingTabBar } from '@/components/navigation/FloatingTabBar';
import { colors, fontFamily } from '@/constants/theme';

/**
 * Home, Appliances, Diagnoses and Profile share the floating dock. Detail and
 * flow screens (scan, intake, chat, new appliance) stay in the parent stack, so
 * the dock hides while they are open.
 */
export default function TabsLayout() {
  return (
    <Tabs
      tabBar={(props) => <FloatingTabBar {...props} />}
      screenOptions={{
        headerStyle: { backgroundColor: colors.background },
        headerShadowVisible: false,
        headerTintColor: colors.heading,
        headerTitleStyle: { fontFamily: fontFamily.semiBold, fontSize: 17 },
        sceneStyle: { backgroundColor: colors.background },
      }}
    >
      <Tabs.Screen name="index" options={{ title: 'Home', headerShown: false }} />
      <Tabs.Screen name="appliances" options={{ title: 'Appliances', headerShown: false }} />
      <Tabs.Screen name="diagnoses" options={{ title: 'Diagnoses', headerShown: false }} />
      <Tabs.Screen name="profile" options={{ title: 'Profile', headerShown: false }} />
    </Tabs>
  );
}
