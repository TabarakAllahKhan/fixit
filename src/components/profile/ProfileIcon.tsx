import Svg, { Circle, Path, Rect } from 'react-native-svg';

/*
 * The mockup's 24-unit stroke icons used on Profile (`#i-user`, `#i-mail`,
 * `#i-camera`, `#i-image`, `#i-trash`, `#i-chev`, `#i-shield`).
 */

export type ProfileIconName = 'user' | 'mail' | 'camera' | 'image' | 'trash' | 'chevron' | 'shield';

interface Props {
  name: ProfileIconName;
  /** Drawn size in dp (mockup `.ico` 24, `.sm` 18, `.xs` 16). */
  size?: number;
  color: string;
  strokeWidth?: number;
}

function Glyph({ name }: { name: ProfileIconName }) {
  switch (name) {
    case 'user':
      return (
        <>
          <Circle cx={12} cy={8} r={3.6} />
          <Path d="M5 20c1.2-3.6 4-5.2 7-5.2s5.8 1.6 7 5.2" />
        </>
      );
    case 'mail':
      return (
        <>
          <Rect x={3.5} y={5.5} width={17} height={13} rx={2.5} />
          <Path d="m4.5 7 7.5 6 7.5-6" />
        </>
      );
    case 'camera':
      return (
        <>
          <Path d="M4 8.5h3l1.6-2.3h6.8L17 8.5h3v11H4z" />
          <Circle cx={12} cy={14} r={3.4} />
        </>
      );
    case 'image':
      return (
        <>
          <Rect x={3.5} y={4.5} width={17} height={15} rx={2.5} />
          <Circle cx={9} cy={10} r={1.6} />
          <Path d="m4.5 17 4.6-4.6 3.3 3.3 2.7-2.7 4.4 4" />
        </>
      );
    case 'trash':
      return <Path d="M4.5 7h15M9.5 7V4.5h5V7M6.5 7l1 12.5h9l1-12.5M10 11v5M14 11v5" />;
    case 'chevron':
      return <Path d="m9 5 7 7-7 7" />;
    case 'shield':
      return (
        <>
          <Path d="M12 3.5 19 6v5.7c0 4.2-2.7 7.4-7 9-4.3-1.6-7-4.8-7-9V6z" />
          <Path d="m9 12 2 2 4-4" />
        </>
      );
  }
}

export function ProfileIcon({ name, size = 24, color, strokeWidth = 1.8 }: Props) {
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <Glyph name={name} />
    </Svg>
  );
}
