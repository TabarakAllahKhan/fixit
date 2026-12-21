import { prefersReducedMotion } from '../utils/motion.js';

// The mockup's `queuePreview` clip (Remotion, 30fps) redone with the Web
// Animations API. Decorative only: no real report data.
const frames = (n) => (n / 30) * 1000;

const CARDS = [
  { reason: 'Unsafe advice', unsafe: true, lines: [86, 58] },
  { reason: 'Wrong for my appliance', lines: [70, 44] },
  { reason: 'Not helpful', lines: [78, 50] },
];

const card = ({ reason, unsafe, lines }) => `
  <div class="qp-card${unsafe ? ' unsafe' : ''}">
    <div class="qp-row">
      <span class="qp-reason">${reason}</span>
      <span class="qp-status${unsafe ? ' qp-swap' : ''}">
        <span class="qp-pill pending"><i></i>Pending</span>
        ${unsafe ? '<span class="qp-pill resolved"><em>✓</em>Resolved</span>' : ''}
      </span>
    </div>
    <div class="qp-lines">${lines.map((width) => `<span style="width:${width}%"></span>`).join('')}</div>
  </div>`;

export function mountQueuePreview(container) {
  container.innerHTML = CARDS.map(card).join('');
  // The CSS already describes the final frame.
  if (prefersReducedMotion()) return;

  container.querySelectorAll('.qp-card').forEach((node, i) => {
    node.animate(
      [
        { opacity: 0, transform: 'translateY(28px)' },
        { opacity: 1, transform: 'translateY(-2px)', offset: 0.75 },
        { opacity: 1, transform: 'translateY(0)' },
      ],
      { delay: frames(4 + i * 8), duration: 600, easing: 'ease-out', fill: 'backwards' },
    );
  });

  const resolve = {
    delay: frames(48),
    duration: frames(10),
    easing: 'cubic-bezier(0.33, 1, 0.68, 1)',
    fill: 'backwards',
  };
  const play = (selector, keyframes, options) =>
    container.querySelector(selector).animate(keyframes, options);

  play('.qp-card.unsafe', [{ '--qp-edge': '#c42a1e' }, { '--qp-edge': '#0e7a3e' }], resolve);
  play('.qp-pill.pending', [{ opacity: 1 }, { opacity: 0 }], resolve);
  play('.qp-pill.resolved', [{ opacity: 0 }, { opacity: 1 }], resolve);
  play(
    '.qp-pill.resolved em',
    [{ transform: 'scale(0)' }, { transform: 'scale(1.3)', offset: 0.6 }, { transform: 'scale(1)' }],
    {
      delay: frames(56),
      duration: 450,
      fill: 'backwards',
    },
  );
}
