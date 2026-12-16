import Svg, { Circle, Path } from 'react-native-svg';
import type { SessionStateKey } from '@/lib/appliance-diagnoses';

export type DetailsIconName = 'plus' | 'trash' | 'refresh' | 'chevron';

const PATHS: Record<DetailsIconName, string> = {
  plus: 'M12 5v14M5 12h14',
  trash: 'M4 7h16M9 7V4.5h6V7M6.5 7l1 13h9l1-13M10 11v6M14 11v6',
  refresh: 'M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7',
  chevron: 'm9 5 7 7-7 7',
};

/** The mockup's 24-unit stroke icons that `AuthIcon` does not have. */
export function DetailsIcon({ name, color, size = 24 }: { name: DetailsIconName; color: string; size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path d={PATHS[name]} fill="none" stroke={color} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

/**
 * The status marks (● ✓ ! ⚙ –) drawn as shapes, so no platform turns one into
 * an emoji.
 */
export function StatusGlyph({ state, color, size }: { state: SessionStateKey; color: string; size: number }) {
  const stroke = { fill: 'none', stroke: color, strokeWidth: 3, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      {state === 'progress' ? <Circle cx={12} cy={12} r={7} fill={color} /> : null}
      {state === 'fixed' || state === 'completed' ? <Path d="m5 12.5 4.5 4.5L19 7" {...stroke} /> : null}
      {state === 'technician' ? <Path d="M12 5v9M12 19h.01" {...stroke} /> : null}
      {state === 'part' ? (
        <>
          <Circle cx={12} cy={12} r={5.5} {...stroke} strokeWidth={2.5} />
          <Path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M18.4 5.6l-2.1 2.1M7.7 16.3l-2.1 2.1" {...stroke} strokeWidth={2.5} />
        </>
      ) : null}
      {state === 'unresolved' || state === 'abandoned' ? <Path d="M6 12h12" {...stroke} /> : null}
    </Svg>
  );
}
