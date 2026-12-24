// One of the hand-authored icons in lottie/admin-animations.js. Plays once and
// replays on hover of the icon or its closest [data-replay] ancestor.
import lottie from 'lottie-web/build/player/lottie_light';
import { useEffect, useRef } from 'react';
import { animationData } from '../lottie/admin-animations.js';
import { prefersReducedMotion } from '../utils/motion.js';

export function AnimatedIcon({ name, size = 28 }) {
  const ref = useRef(null);

  useEffect(() => {
    const node = ref.current;
    const still = prefersReducedMotion();
    const item = lottie.loadAnimation({
      container: node,
      renderer: 'svg',
      loop: false,
      autoplay: !still,
      animationData: animationData(name),
    });
    const host = node.closest('[data-replay]') ?? node;
    const replay = () => item.goToAndPlay(0, true);
    if (still) item.addEventListener('DOMLoaded', () => item.goToAndStop(item.totalFrames - 1, true));
    else host.addEventListener('mouseenter', replay);
    return () => {
      host.removeEventListener('mouseenter', replay);
      item.destroy();
    };
  }, [name]);

  return (
    <span
      ref={ref}
      className="lottie"
      style={{ width: size, height: size, display: 'inline-block', flex: 'none' }}
      aria-hidden="true"
    />
  );
}
