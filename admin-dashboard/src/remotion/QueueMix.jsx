// The `queueMix` clip from the approved mockup (mockups/home-blue/admin-remotion.js):
// the review queue as one stacked bar. `counts` comes from the API.
import { STATUSES } from '../utils/format.js';
import { tween } from './timing.js';

export const QUEUE_MIX_FRAMES = 75;

const COLORS = {
  PENDING: 'var(--amber)',
  IN_REVIEW: 'var(--brand)',
  RESOLVED: 'var(--success)',
  DISMISSED: 'var(--neutral-dot)',
};

export function QueueMix({ frame, counts }) {
  const keys = Object.keys(STATUSES);
  const total = keys.reduce((sum, key) => sum + counts[key], 0);
  const open = counts.PENDING + counts.IN_REVIEW;
  const percent = (key) => (total ? `${Math.round((counts[key] / total) * 100)}%` : '');

  return (
    <div className="queue-body">
      <div className="queue-head">
        Review queue
        <span>
          <b>{Math.round(tween(frame, 10, 40, 0, open))}</b> of {total} need a decision
        </span>
      </div>
      <div className="queue-bar" aria-hidden="true">
        {keys
          .filter((key) => counts[key])
          .map((key) => {
            const i = keys.indexOf(key);
            return (
              <i
                key={key}
                style={{
                  flex: `${counts[key]} 1 0`,
                  background: COLORS[key],
                  transform: `scaleX(${tween(frame, 4 + i * 7, 22 + i * 7)})`,
                }}
              />
            );
          })}
      </div>
      <div className="queue-key">
        {keys.map((key, i) => {
          const shown = tween(frame, 20 + i * 5, 34 + i * 5);
          return (
            <span key={key} style={{ opacity: shown, transform: `translateY(${(1 - shown) * 6}px)` }}>
              <i style={{ background: COLORS[key] }} />
              {STATUSES[key].label}
              <b>{Math.round(tween(frame, 20 + i * 5, 44 + i * 5, 0, counts[key]))}</b>
              {percent(key)}
            </span>
          );
        })}
      </div>
    </div>
  );
}
