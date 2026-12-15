import { useIsFocused } from 'expo-router';
import { StatusBar } from 'expo-status-bar';

/**
 * Light status-bar text for the blue auth screens, only while focused, so dark
 * text returns on the screens pushed above them (Forgot Password, the app).
 */
export function FocusedStatusBar() {
  return useIsFocused() ? <StatusBar style="light" /> : null;
}
