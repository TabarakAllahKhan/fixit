import { Stack } from 'expo-router';
import { colors, fontFamily } from '@/constants/theme';
import { ToastProvider } from '@/context/ToastContext';

export default function AppLayout() {
  return (
    <ToastProvider>
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: colors.background },
          headerShadowVisible: false,
          headerTintColor: colors.heading,
          headerTitleStyle: { fontFamily: fontFamily.semiBold, fontSize: 17 },
          contentStyle: { backgroundColor: colors.background },
        }}
      >
        {/* Home, Appliances, Diagnoses and Profile: the floating tab dock. */}
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        {/* Draws its own app bar (Penpot "Profile — 02"). */}
        <Stack.Screen name="change-password" options={{ headerShown: false }} />
        {/* Draws its own blue header (mockup "notifications-screen"). */}
        <Stack.Screen name="notifications" options={{ headerShown: false }} />
        <Stack.Screen name="scan"options={{ title: 'Scan sticker' }} />
        <Stack.Screen name="appliances/new" options={{ title: 'New appliance' }} />
        {/* Appliance Details and per-appliance history draw their own app bar (Penpot "Appliance"). */}
        <Stack.Screen name="appliances/[id]/index" options={{ headerShown: false }} />
        <Stack.Screen name="appliances/[id]/history" options={{ headerShown: false }} />
        <Stack.Screen name="diagnose/new" options={{ title: 'Describe the problem' }} />
        {/* Draws its own app bar (Penpot "Diagnosis Chat"). */}
        <Stack.Screen name="diagnose/[id]" options={{ title: 'Diagnosis', headerShown: false }} />
      </Stack>
    </ToastProvider>
  );
}
