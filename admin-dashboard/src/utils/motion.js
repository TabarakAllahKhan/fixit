import lottie from 'lottie-web/build/player/lottie_light';

export const prefersReducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

let sequence = 0;

// Plays public/lottie/<name>.json once (hover replays it). Reduced motion shows
// a static frame. `loop` is only for the in-flight spinner.
export function mountLottie(container, name, { loop = false } = {}) {
  if (container.dataset.lottieId) lottie.destroy(container.dataset.lottieId);
  container.replaceChildren();

  const still = prefersReducedMotion();
  sequence += 1;
  const id = `${name}-${sequence}`;
  container.dataset.lottieId = id;

  const animation = lottie.loadAnimation({
    name: id,
    container,
    renderer: 'svg',
    loop: loop && !still,
    autoplay: !still,
    path: `${import.meta.env.BASE_URL}lottie/${name}.json`,
  });

  if (still) {
    animation.addEventListener('DOMLoaded', () =>
      animation.goToAndStop(loop ? 10 : animation.totalFrames - 1, true),
    );
  } else if (!loop) {
    const host = container.closest('[data-replay]') ?? container;
    host.onmouseenter = () => animation.goToAndPlay(0, true);
  }
}
