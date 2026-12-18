import Svg, { Circle, Path, Rect } from 'react-native-svg';

export type ChatIconName =
  | 'back'
  | 'more'
  | 'camera'
  | 'mic'
  | 'send'
  | 'flag'
  | 'copy'
  | 'finish'
  | 'image'
  | 'scan'
  | 'plus'
  | 'close'
  | 'edit'
  | 'check'
  | 'refresh';

interface Props {
  name: ChatIconName;
  color: string;
  /** Mockup `.ico` 24, `.sm` 18, `.xs` 16. */
  size?: 24 | 18 | 16 | 12;
  strokeWidth?: number;
}

/** The chat mockup's 24-unit stroke symbols (`#i-…`), drawn with react-native-svg. */
export function ChatIcon({ name, color, size = 24, strokeWidth = size === 16 ? 2.2 : 1.8 }: Props) {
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
      accessibilityElementsHidden
      importantForAccessibility="no"
    >
      {name === 'back' ? (
        <>
          <Path d="M19 12H5" />
          <Path d="m11 6-6 6 6 6" />
        </>
      ) : null}
      {name === 'more' ? <Path d="M6 12h.01M12 12h.01M18 12h.01" strokeWidth={3} /> : null}
      {name === 'camera' ? (
        <>
          <Path d="M4 8.5h3l1.6-2.3h6.8L17 8.5h3v11H4z" />
          <Circle cx={12} cy={14} r={3.4} />
        </>
      ) : null}
      {name === 'mic' ? (
        <>
          <Rect x={9} y={3.5} width={6} height={11} rx={3} />
          <Path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v2.5" />
        </>
      ) : null}
      {name === 'send' ? (
        <>
          <Path d="M4 12 20 4l-6 16-3-7z" />
          <Path d="m11 13 9-9" />
        </>
      ) : null}
      {name === 'flag' ? (
        <>
          <Path d="M6 21V4" />
          <Path d="M6 4.5c4-2 7 2 12 0v9c-5 2-8-2-12 0" />
        </>
      ) : null}
      {name === 'copy' ? (
        <>
          <Rect x={8.5} y={8.5} width={11} height={11} rx={2.5} />
          <Path d="M15.5 8.5V6A1.5 1.5 0 0 0 14 4.5H6A1.5 1.5 0 0 0 4.5 6v8A1.5 1.5 0 0 0 6 15.5h2.5" />
        </>
      ) : null}
      {name === 'finish' ? (
        <>
          <Circle cx={12} cy={12} r={8.5} />
          <Path d="m8.5 12.3 2.4 2.4 4.8-5" />
        </>
      ) : null}
      {name === 'image' ? (
        <>
          <Rect x={3.5} y={4.5} width={17} height={15} rx={2.5} />
          <Circle cx={9} cy={10} r={1.6} />
          <Path d="m4.5 17 4.6-4.6 3.3 3.3 2.7-2.7 4.4 4" />
        </>
      ) : null}
      {name === 'scan' ? (
        <>
          <Path d="M4 9V6.5A2.5 2.5 0 0 1 6.5 4H9" />
          <Path d="M15 4h2.5A2.5 2.5 0 0 1 20 6.5V9" />
          <Path d="M20 15v2.5a2.5 2.5 0 0 1-2.5 2.5H15" />
          <Path d="M9 20H6.5A2.5 2.5 0 0 1 4 17.5V15" />
          <Path d="M4 12h16" />
        </>
      ) : null}
      {name === 'plus' ? <Path d="M12 5v14M5 12h14" /> : null}
      {name === 'close' ? <Path d="M6 6 18 18M18 6 6 18" /> : null}
      {name === 'edit' ? (
        <>
          <Path d="M4 20h4L19 9l-4-4L4 16z" />
          <Path d="m13.5 6.5 4 4" />
        </>
      ) : null}
      {name === 'check' ? <Path d="m5 12.5 4.5 4.5L19 7" /> : null}
      {name === 'refresh' ? (
        <>
          <Path d="M20 12a8 8 0 1 1-2.4-5.7" />
          <Path d="M20 4.5v3.6h-3.6" />
        </>
      ) : null}
    </Svg>
  );
}
