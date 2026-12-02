import { useWindowDimensions } from 'react-native';
import { isCompactHeight } from '@/lib/home-layout';

/** True on short phones (e.g. 375×667, 360×640); see `isCompactHeight`. */
export function useCompactHeight(): boolean {
  const { height } = useWindowDimensions();
  return isCompactHeight(height);
}
