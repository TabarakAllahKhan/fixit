// Plays public/lottie/<name>.json once (hover replays it). Reduced motion shows
// a static frame. `loop` is only for the in-flight spinner.
import lottie from 'lottie-web/build/player/lottie_light';
import { useEffect, useRef } from 'react';
import { prefersReducedMotion } from '../utils/motion.js';

export function LottieFile({ name, loop = false }) {
  const ref = useRef(null);

  useEffect(() => {
    const node = ref.current;
    const still = prefersReducedMotion();
    const animation = lottie.loadAnimation({
      container: node,
      renderer: 'svg',
      loop: loop && !still,
      autoplay: !still,
      path: `${import.meta.env.BASE_URL}lottie/${name}.json`,
    });
    const host = node.closest('[data-replay]') ?? node;
    const replay = () => animation.goToAndPlay(0, true);
    if (still) {
      animation.addEventListener('DOMLoaded', () =>
        animation.goToAndStop(loop ? 10 : animation.totalFrames - 1, true),
      );
    } else if (!loop) {
      host.addEventListener('mouseenter', replay);
    }
    return () => {
      host.removeEventListener('mouseenter', replay);
      animation.destroy();
    };
  }, [name, loop]);

  return <span ref={ref} className="lottie" aria-hidden="true" />;
}
