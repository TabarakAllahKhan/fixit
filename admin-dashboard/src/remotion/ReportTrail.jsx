// The `reportTrail` clip from the approved mockup (mockups/home-blue/admin-remotion.js):
// the line draws, each stop pops in, then its label fades up.
import { spring } from 'remotion';
import { tween } from './timing.js';

export const REPORT_TRAIL_FRAMES = 70;

export function ReportTrail({ frame, steps }) {
  return (
    <ol className="trail">
      {steps.map((step, i) => {
        const at = 4 + i * 8;
        const pop = spring({ frame: frame - at, fps: 30, config: { damping: 11, stiffness: 180 } });
        const shown = tween(frame, at + 4, at + 16);
        const label = { opacity: shown, transform: `translateY(${(1 - shown) * 6}px)` };
        return (
          // The connector before this stop is drawn by CSS from --line.
          <li key={step.label} className={step.tone} style={{ '--line': tween(frame, at - 6, at) }}>
            <span className="stop" aria-hidden="true" style={{ transform: `scale(${pop})` }}>
              {step.glyph}
            </span>
            <b style={label}>{step.label}</b>
            <small style={label}>{step.time}</small>
          </li>
        );
      })}
    </ol>
  );
}
