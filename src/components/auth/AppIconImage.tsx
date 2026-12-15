import { Image } from 'react-native';

/** The user's app icon, cropped like the mockup's `.app-icon` (never redrawn). */
export function AppIconImage({ size, radius }: { size: number; radius: number }) {
  return (
    <Image
      source={require('../../../assets/images/fixit-tools-icon.png')}
      accessibilityRole="image"
      accessibilityLabel="Fix-It logo"
      style={{ width: size, height: size, borderRadius: radius }}
    />
  );
}
