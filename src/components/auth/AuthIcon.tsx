import Svg, { Circle, Path, Rect } from 'react-native-svg';

export type AuthIconName = 'back' | 'user' | 'lock' | 'mail' | 'eye' | 'eyeOff' | 'check' | 'alert' | 'shield' | 'chat' | 'arrow' | 'key' | 'info';

interface Props {
  name: AuthIconName;
  color: string;
  size?: number;
  strokeWidth?: number;
}

/** The mockup's 24-unit stroke icon family (`#i-…` symbols). */
export function AuthIcon({ name, color, size = 18, strokeWidth = 1.8 }: Props) {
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
      {name === 'back' ? (
        <>
          <Path d="M19 12H5" />
          <Path d="m11 6-6 6 6 6" />
        </>
      ) : null}
      {name === 'user' ? (
        <>
          <Circle cx={12} cy={8} r={3.6} />
          <Path d="M5 20c1.2-3.6 4-5.2 7-5.2s5.8 1.6 7 5.2" />
        </>
      ) : null}
      {name === 'lock' ? (
        <>
          <Rect x={5} y={10.5} width={14} height={10} rx={2.5} />
          <Path d="M8 10.5V8a4 4 0 0 1 8 0v2.5" />
        </>
      ) : null}
      {name === 'mail' ? (
        <>
          <Rect x={3.5} y={5.5} width={17} height={13} rx={2.5} />
          <Path d="m4.5 7 7.5 6 7.5-6" />
        </>
      ) : null}
      {name === 'eye' ? (
        <>
          <Path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z" />
          <Circle cx={12} cy={12} r={3} />
        </>
      ) : null}
      {name === 'eyeOff' ? (
        <>
          <Path d="M4 4l16 16" />
          <Path d="M9.9 5.8A9.7 9.7 0 0 1 12 5.5c6 0 9.5 6.5 9.5 6.5a16 16 0 0 1-3 3.7M6.3 7.6A15.5 15.5 0 0 0 2.5 12S6 18.5 12 18.5a9.3 9.3 0 0 0 4.2-1" />
          <Path d="M9.9 10a3 3 0 0 0 4.1 4.1" />
        </>
      ) : null}
      {name === 'check' ? <Path d="m5 12.5 4.5 4.5L19 7" /> : null}
      {name === 'shield' ? (
        <>
          <Path d="M12 3.5 19 6v5.7c0 4.2-2.7 7.4-7 9-4.3-1.6-7-4.8-7-9V6z" />
          <Path d="m9 12 2 2 4-4" />
        </>
      ) : null}
      {name === 'chat' ? <Path d="M4.5 6.5h15v9h-8l-4 3.5v-3.5h-3z" /> : null}
      {name === 'arrow' ? (
        <>
          <Path d="M5 12h13" />
          <Path d="m13 7 5 5-5 5" />
        </>
      ) : null}
      {name === 'key' ? (
        <>
          <Circle cx={8} cy={15} r={4} />
          <Path d="m11 12 8.5-8.5M16 7l2.5 2.5M14 9l2 2" />
        </>
      ) : null}
      {name === 'info' ? (
        <>
          <Circle cx={12} cy={12} r={8.5} />
          <Path d="M12 11v5.2" />
          <Path d="M12 7.8h.01" />
        </>
      ) : null}
      {name === 'alert' ? (
        <>
          <Path d="M10.4 4.8 3.2 17a2 2 0 0 0 1.7 3h14.2a2 2 0 0 0 1.7-3L13.6 4.8a1.8 1.8 0 0 0-3.2 0Z" />
          <Path d="M12 9.5v4.2" />
          <Path d="M12 17h.01" />
        </>
      ) : null}
    </Svg>
  );
}
