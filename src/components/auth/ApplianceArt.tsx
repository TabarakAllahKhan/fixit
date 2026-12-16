import { useId } from 'react';
import Svg, { Circle, Defs, LinearGradient, Path, RadialGradient, Rect, Stop } from 'react-native-svg';
import { applianceArtColors as art } from '@/constants/theme';

export type ApplianceArtKind = 'washer' | 'fridge' | 'kettle' | 'dishwasher' | 'ac' | 'micro' | 'tv' | 'oven' | 'dryer' | 'plug';

/** The mockup's 120-unit appliance pictures (`#a-washer`, `#a-fridge`, `#a-kettle`, `#a-dishwasher`, `#a-ac`, `#a-micro`, `#a-tv`, `#a-plug`, and `#a-oven`, `#a-dryer` from `appliance-art-oven-dryer.html`). */
export function ApplianceArt({ kind, size }: { kind: ApplianceArtKind; size: number }) {
  // Gradient ids are document-wide on web: a copy on a hidden screen would take them over.
  const id = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  return (
    <Svg width={size} height={size} viewBox="0 0 120 120">
      <Defs>
        <LinearGradient id={`artBody${id}`} x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={art.body[0]} />
          <Stop offset="1" stopColor={art.body[1]} />
        </LinearGradient>
        <LinearGradient id={`artSteel${id}`} x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor={art.steel[0]} />
          <Stop offset="1" stopColor={art.steel[1]} />
        </LinearGradient>
        <RadialGradient id={`artGlass${id}`} cx="0.38" cy="0.32" r="0.8">
          <Stop offset="0" stopColor={art.glass[0]} />
          <Stop offset="0.45" stopColor={art.glass[1]} />
          <Stop offset="1" stopColor={art.glass[2]} />
        </RadialGradient>
        <LinearGradient id={`artDark${id}`} x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor={art.dark[0]} />
          <Stop offset="1" stopColor={art.dark[1]} />
        </LinearGradient>
        <LinearGradient id={`artScreen${id}`} x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor={art.screen[0]} />
          <Stop offset="0.55" stopColor={art.screen[1]} />
          <Stop offset="1" stopColor={art.screen[2]} />
        </LinearGradient>
      </Defs>

      {kind === 'washer' ? (
        <>
          <Rect x={22} y={12} width={76} height={98} rx={12} fill={`url(#artBody${id})`} stroke={art.outline} strokeWidth={2} />
          <Path d="M22 32h76" stroke={art.outline} strokeWidth={2} />
          <Circle cx={35} cy={22} r={4} fill={art.outline} />
          <Circle cx={46} cy={22} r={2.5} fill={art.outline} />
          <Rect x={58} y={18} width={22} height={8} rx={3} fill={art.screen[1]} />
          <Circle cx={88} cy={22} r={4.5} fill={art.white} stroke={art.outlineStrong} strokeWidth={2} />
          <Circle cx={60} cy={70} r={29} fill={art.drum} stroke={art.outlineStrong} strokeWidth={3} />
          <Circle cx={60} cy={70} r={22} fill={`url(#artGlass${id})`} />
          <Path d="M38 73c7-5 15 5 22 0s15-5 22 0a22 22 0 0 1-44 0z" fill={art.water} opacity={0.55} />
          <Path d="M47 59a16 16 0 0 1 12-5" stroke={art.white} strokeWidth={3} strokeLinecap="round" fill="none" opacity={0.75} />
          <Rect x={28} y={108} width={12} height={4} rx={2} fill={art.foot} />
          <Rect x={80} y={108} width={12} height={4} rx={2} fill={art.foot} />
        </>
      ) : null}

      {kind === 'fridge' ? (
        <>
          <Rect x={32} y={6} width={56} height={106} rx={10} fill={`url(#artSteel${id})`} stroke={art.outlineStrong} strokeWidth={2} />
          <Path d="M32 44h56" stroke={art.outlineStrong} strokeWidth={2} />
          <Rect x={39} y={18} width={4} height={18} rx={2} fill={art.handle} />
          <Rect x={39} y={54} width={4} height={32} rx={2} fill={art.handle} />
          <Rect x={62} y={16} width={18} height={11} rx={3} fill={`url(#artScreen${id})`} />
          <Path d="M78 52v50" stroke={art.white} strokeWidth={3} strokeLinecap="round" opacity={0.7} />
          <Rect x={38} y={110} width={10} height={4} rx={2} fill={art.foot} />
          <Rect x={72} y={110} width={10} height={4} rx={2} fill={art.foot} />
        </>
      ) : null}

      {kind === 'dishwasher' ? (
        <>
          <Rect x={20} y={10} width={80} height={100} rx={10} fill={`url(#artSteel${id})`} stroke={art.outlineStrong} strokeWidth={2} />
          <Path d="M20 28h80" stroke={art.outlineStrong} strokeWidth={2} />
          <Rect x={30} y={15} width={22} height={8} rx={3} fill={art.screen[1]} />
          <Circle cx={86} cy={19} r={4.5} fill={art.white} stroke={art.outlineStrong} strokeWidth={2} />
          <Rect x={42} y={36} width={36} height={6} rx={3} fill={art.handle} />
          <Path d="M30 54h60M30 66h60" stroke={art.white} strokeWidth={3} opacity={0.7} strokeLinecap="round" />
          <Path d="M60 74c-5 7-7 10-7 13a7 7 0 0 0 14 0c0-3-2-6-7-13z" fill={art.drop} />
          <Rect x={26} y={108} width={10} height={4} rx={2} fill={art.foot} />
          <Rect x={84} y={108} width={10} height={4} rx={2} fill={art.foot} />
        </>
      ) : null}

      {kind === 'ac' ? (
        <>
          <Rect x={8} y={30} width={104} height={40} rx={12} fill={`url(#artBody${id})`} stroke={art.outline} strokeWidth={2} />
          <Path d="M14 56h92" stroke={art.outline} strokeWidth={2} />
          <Rect x={18} y={60} width={84} height={5} rx={2.5} fill={art.vent} />
          <Circle cx={98} cy={42} r={2.6} fill={art.power} />
          <Rect x={18} y={39} width={24} height={5} rx={2.5} fill={art.chip} />
          <Path
            d="M30 80c7 5 7 12 0 18M60 80c7 5 7 12 0 18M90 80c7 5 7 12 0 18"
            stroke={art.drop}
            strokeWidth={3.5}
            fill="none"
            strokeLinecap="round"
          />
        </>
      ) : null}

      {kind === 'micro' ? (
        <>
          <Rect x={8} y={28} width={104} height={66} rx={10} fill={`url(#artBody${id})`} stroke={art.outline} strokeWidth={2} />
          <Rect x={16} y={36} width={66} height={50} rx={6} fill={`url(#artDark${id})`} />
          <Path d="M24 42h18L30 80h-8z" fill={art.white} opacity={0.08} />
          <Rect x={88} y={38} width={18} height={8} rx={2} fill={art.screen[1]} />
          <Circle cx={91} cy={55} r={2} fill={art.keypad} />
          <Circle cx={97} cy={55} r={2} fill={art.keypad} />
          <Circle cx={103} cy={55} r={2} fill={art.keypad} />
          <Circle cx={91} cy={62} r={2} fill={art.keypad} />
          <Circle cx={97} cy={62} r={2} fill={art.keypad} />
          <Circle cx={103} cy={62} r={2} fill={art.keypad} />
          <Circle cx={97} cy={77} r={5} fill={art.white} stroke={art.outlineStrong} strokeWidth={2} />
          <Rect x={16} y={94} width={10} height={4} rx={2} fill={art.foot} />
          <Rect x={94} y={94} width={10} height={4} rx={2} fill={art.foot} />
        </>
      ) : null}

      {kind === 'tv' ? (
        <>
          <Rect x={8} y={20} width={104} height={66} rx={8} fill={art.base} />
          <Rect x={13} y={25} width={94} height={56} rx={4} fill={`url(#artScreen${id})`} />
          <Path
            d="M13 70c20-16 40 6 60-8s26-4 34-2V77a4 4 0 0 1-4 4H17a4 4 0 0 1-4-4z"
            fill={art.white}
            opacity={0.12}
          />
          <Path d="M50 86l-6 14h32l-6-14" fill={art.outlineStrong} />
        </>
      ) : null}

      {kind === 'oven' ? (
        <>
          <Rect x={20} y={10} width={80} height={100} rx={10} fill={`url(#artSteel${id})`} stroke={art.outlineStrong} strokeWidth={2} />
          <Path d="M20 34h80" stroke={art.outlineStrong} strokeWidth={2} />
          <Circle cx={33} cy={22} r={4.5} fill={art.white} stroke={art.outlineStrong} strokeWidth={2} />
          <Circle cx={87} cy={22} r={4.5} fill={art.white} stroke={art.outlineStrong} strokeWidth={2} />
          <Rect x={47} y={18} width={26} height={8} rx={3} fill={art.screen[1]} />
          <Rect x={34} y={40} width={52} height={6} rx={3} fill={art.handle} />
          <Rect x={30} y={52} width={60} height={46} rx={6} fill={`url(#artDark${id})`} />
          <Path d="M38 58h16L44 92h-6z" fill={art.white} opacity={0.08} />
          <Path d="M38 80h44M38 68h44" stroke={art.keypad} strokeWidth={2} strokeLinecap="round" />
          <Rect x={26} y={108} width={10} height={4} rx={2} fill={art.foot} />
          <Rect x={84} y={108} width={10} height={4} rx={2} fill={art.foot} />
        </>
      ) : null}

      {kind === 'dryer' ? (
        <>
          <Rect x={22} y={12} width={76} height={98} rx={12} fill={`url(#artBody${id})`} stroke={art.outline} strokeWidth={2} />
          <Path d="M22 32h76" stroke={art.outline} strokeWidth={2} />
          <Rect x={30} y={18} width={24} height={8} rx={3} fill={art.screen[1]} />
          <Circle cx={86} cy={22} r={4.5} fill={art.white} stroke={art.outlineStrong} strokeWidth={2} />
          <Circle cx={60} cy={70} r={29} fill={art.drum} stroke={art.outlineStrong} strokeWidth={3} />
          <Circle cx={60} cy={70} r={22} fill={`url(#artDark${id})`} />
          <Path
            d="M50 62c6 6-6 10 0 16M60 62c6 6-6 10 0 16M70 62c6 6-6 10 0 16"
            stroke={art.drop}
            strokeWidth={3.5}
            strokeLinecap="round"
            fill="none"
          />
          <Rect x={28} y={108} width={12} height={4} rx={2} fill={art.foot} />
          <Rect x={80} y={108} width={12} height={4} rx={2} fill={art.foot} />
        </>
      ) : null}

      {kind === 'plug' ? (
        <>
          <Rect x={50} y={6} width={6} height={18} rx={3} fill={art.foot} />
          <Rect x={64} y={6} width={6} height={18} rx={3} fill={art.foot} />
          <Rect x={38} y={20} width={44} height={46} rx={12} fill={`url(#artScreen${id})`} />
          <Path d="M64 30 54 45h8l-4 13 12-17h-8z" fill={art.white} />
          <Path d="M60 66v16c0 14-26 10-26 26" stroke={art.base} strokeWidth={6} fill="none" strokeLinecap="round" />
        </>
      ) : null}

      {kind === 'kettle' ? (
        <>
          <Path d="M20 40c-4-5 4-8 0-14M30 34c-4-5 4-8 0-14" stroke={art.foot} strokeWidth={3} fill="none" strokeLinecap="round" opacity={0.6} />
          <Path d="M86 56c14 0 18 8 18 18s-4 18-14 22" fill="none" stroke={art.handle} strokeWidth={7} strokeLinecap="round" />
          <Path d="M30 58 14 50l4 14 12 6z" fill={`url(#artSteel${id})`} stroke={art.outlineStrong} strokeWidth={2} strokeLinejoin="round" />
          <Path d="M34 48h52l8 52a8 8 0 0 1-8 9H34a8 8 0 0 1-8-9z" fill={`url(#artBody${id})`} stroke={art.outline} strokeWidth={2} />
          <Path d="M38 48c2-12 10-18 22-18s20 6 22 18z" fill={`url(#artSteel${id})`} stroke={art.outlineStrong} strokeWidth={2} />
          <Rect x={54} y={22} width={12} height={9} rx={4} fill={art.handle} />
          <Rect x={44} y={62} width={8} height={34} rx={4} fill={`url(#artGlass${id})`} />
          <Rect x={26} y={106} width={68} height={7} rx={3.5} fill={art.base} />
        </>
      ) : null}
    </Svg>
  );
}
