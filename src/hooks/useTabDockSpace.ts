import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { tabDock } from '@/constants/theme';

/** Height the floating tab dock covers; tab screens pad their scroll content by it. */
export function useTabDockSpace(): number {
  const insets = useSafeAreaInsets();
  return tabDock.gap + tabDock.height + tabDock.bottom(insets.bottom);
}
