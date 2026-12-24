// The `queuePreview` clip from the approved sign-in mockup
// (mockups/home-blue/admin-login-remotion.js). Decorative only: no real report data.
import { interpolateColors, spring } from 'remotion';
import { tween } from './timing.js';

export const QUEUE_PREVIEW_FRAMES = 80;

const CARDS = [
  { reason: 'Unsafe advice', unsafe: true, lines: [86, 58] },
  { reason: 'Wrong for my appliance', lines: [70, 44] },
  { reason: 'Not helpful', lines: [78, 50] },
];

export function QueuePreview({ frame }) {
  const resolve = tween(frame, 48, 58);
  const tick = spring({ frame: frame - 56, fps: 30, config: { damping: 10, stiffness: 200 } });

  return (
    <div className="qp" aria-hidden="true">
      {CARDS.map(({ reason, unsafe, lines }, i) => {
        const p = spring({ frame: frame - (4 + i * 8), fps: 30, config: { damping: 15, stiffness: 150 } });
        return (
          <div
            key={reason}
            className={`qp-card${unsafe ? ' unsafe' : ''}`}
            style={{
              opacity: Math.max(0, Math.min(1, p * 1.4)),
              transform: `translateY(${(1 - p) * 28}px)`,
              ...(unsafe && { '--qp-edge': interpolateColors(resolve, [0, 1], ['#c42a1e', '#0e7a3e']) }),
            }}
          >
            <div className="qp-row">
              <span className="qp-reason">{reason}</span>
              <span className={`qp-status${unsafe ? ' qp-swap' : ''}`}>
                <span className="qp-pill pending" style={unsafe ? { opacity: 1 - resolve } : undefined}>
                  <i />
                  Pending
                </span>
                {unsafe && (
                  <span className="qp-pill resolved" style={{ opacity: resolve }}>
                    <em style={{ transform: `scale(${tick})` }}>✓</em>Resolved
                  </span>
                )}
              </span>
            </div>
            <div className="qp-lines">
              {lines.map((width) => (
                <span key={width} style={{ width: `${width}%` }} />
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}
