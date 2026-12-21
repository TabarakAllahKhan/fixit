import { STATUSES } from '../../utils/format.js';
import { prefersReducedMotion } from '../../utils/motion.js';

const COLORS = {
  PENDING: 'var(--amber)',
  IN_REVIEW: 'var(--brand)',
  RESOLVED: 'var(--success)',
  DISMISSED: 'var(--neutral-dot)',
};

// The mockup's `queueMix` clip as one stacked bar. `counts` comes from the API.
export function renderQueue(container, counts) {
  const keys = Object.keys(STATUSES);
  const total = keys.reduce((sum, key) => sum + counts[key], 0);
  const open = counts.PENDING + counts.IN_REVIEW;
  const percent = (key) => (total ? `${Math.round((counts[key] / total) * 100)}%` : '');

  container.innerHTML = `
    <div class="queue-head">Review queue<span><b>${open}</b> of ${total} need a decision</span></div>
    <div class="queue-bar" aria-hidden="true">${keys
      .filter((key) => counts[key])
      .map((key) => `<i style="flex:${counts[key]} 1 0;background:${COLORS[key]}"></i>`)
      .join('')}</div>
    <div class="queue-key">${keys
      .map(
        (key) =>
          `<span><i style="background:${COLORS[key]}"></i>${STATUSES[key].label}<b>${counts[key]}</b>${percent(key)}</span>`,
      )
      .join('')}</div>`;

  if (prefersReducedMotion()) return;
  container.querySelectorAll('.queue-bar i').forEach((segment, i) => {
    segment.animate([{ transform: 'scaleX(0)' }, { transform: 'scaleX(1)' }], {
      duration: 600,
      delay: i * 230,
      easing: 'cubic-bezier(0.33, 1, 0.68, 1)',
      fill: 'backwards',
    });
  });
}
