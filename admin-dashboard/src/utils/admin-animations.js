// Hand-authored Lottie icons from the approved mockup (admin-lottie.js; `flag`
// from lottie-anims.js). Each plays once and replays on hover.
import lottie from 'lottie-web/build/player/lottie_light';
import { prefersReducedMotion } from './motion.js';

const C = {
  white: [1, 1, 1],
  brand: [0.043, 0.361, 0.941], // #0B5CF0
  sky: [0.247, 0.722, 1], // #3FB8FF
  success: [0.055, 0.478, 0.243], // #0E7A3E
  warning: [0.604, 0.345, 0.024], // #9A5806
  amber: [0.886, 0.541, 0.031], // #E28A08
  error: [0.769, 0.165, 0.118], // #C42A1E
  grey: [0.541, 0.584, 0.671], // #8A95AB
};
const EASE = { i: { x: 0.3, y: 1 }, o: { x: 0.6, y: 0 } };
const arr = (v) => (Array.isArray(v) ? v : [v]);
const isAnim = (v) => v && typeof v === 'object' && !Array.isArray(v) && 'a' in v;
const val = (v) => (isAnim(v) ? v : { a: 0, k: v });
function kf(keys) {
  return { a: 1, k: keys.map(([t, s], i) => Object.assign({ t, s: arr(s) }, i < keys.length - 1 ? EASE : {})) };
}
const el = (size, p = [0, 0]) => ({ ty: 'el', d: 1, p: val(p), s: val(size) });
const rc = (size, r = 0, p = [0, 0]) => ({ ty: 'rc', d: 1, p: val(p), s: val(size), r: val(r) });
const sh = (v, closed = false) => ({ ty: 'sh', d: 1, ks: val({ i: v.map(() => [0, 0]), o: v.map(() => [0, 0]), v, c: closed }) });
const fl = (c, o = 100) => ({ ty: 'fl', c: val([...c, 1]), o: val(o), r: 1 });
const stk = (c, w, o = 100) => ({ ty: 'st', c: val([...c, 1]), o: val(o), w: val(w), lc: 2, lj: 2, ml: 4 });
const tm = (s, e) => ({ ty: 'tm', s: val(s), e: val(e), o: val(0), m: 1 });
const tr = ({ p = [0, 0], a = [0, 0], s = [100, 100], r = 0, o = 100 } = {}) => ({
  ty: 'tr', p: val(p), a: val(a), s: val(s), r: val(r), o: val(o), sk: val(0), sa: val(0),
});
const gr = (items, t) => ({ ty: 'gr', it: [...items, tr(t)] });
function layer(shapes, ks = {}) {
  const { p = [0, 0, 0], a = [0, 0, 0], r = 0, o = 100, s = [100, 100, 100] } = ks;
  return { ddd: 0, ty: 4, sr: 1, ao: 0, bm: 0, ip: 0, op: 1, st: 0, shapes, ks: { o: val(o), r: val(r), p: val(p), a: val(a), s: val(s) } };
}
function comp(name, op, layers) {
  layers.forEach((l, i) => { l.ind = i + 1; l.nm = `${name}-${i + 1}`; l.op = op; });
  return { v: '5.7.4', fr: 60, ip: 0, op, w: 56, h: 56, nm: name, ddd: 0, assets: [], layers };
}
const pop = (at = 0) => kf([[at, [0, 0, 100]], [at + 14, [112, 112, 100]], [at + 24, [100, 100, 100]]]);

const ANIMS = {
  /** All reports: three report cards slide into a stack. */
  all(tone) {
    const c = tone === 'light' ? C.white : C.brand;
    const card = (y, at, o) => {
      const l = layer([gr([rc([30, 9], 3), fl(c, o)])], { p: [28, y, 0] });
      l.ks.p = kf([[at, [44, y, 0]], [at + 18, [28, y, 0]]]);
      l.ks.o = kf([[at, 0], [at + 12, 100]]);
      return l;
    };
    return comp('all', 60, [card(16, 0, 35), card(28, 8, 65), card(40, 16, 100)]);
  },
  /** Pending: an hourglass that turns over once. */
  pending() {
    const glass = layer([
      gr([sh([[17, 12], [39, 12]]), stk(C.warning, 3.4)]),
      gr([sh([[17, 44], [39, 44]]), stk(C.warning, 3.4)]),
      gr([sh([[20, 12], [20, 18], [28, 28], [20, 38], [20, 44], [36, 44], [36, 38], [28, 28], [36, 18], [36, 12]], true), stk(C.warning, 3)]),
      gr([sh([[22, 42], [34, 42], [28, 34]], true), fl(C.amber)]),
    ], { a: [28, 28, 0], p: [28, 28, 0] });
    glass.ks.r = kf([[14, 0], [44, 180]]);
    return comp('pending', 60, [glass]);
  },
  /** In review: a magnifier sweeps across a document. */
  review() {
    const doc = layer([gr([rc([26, 32], 5, [24, 28]), stk(C.brand, 3)]), gr([sh([[17, 22], [31, 22]]), stk(C.brand, 3)]), gr([sh([[17, 30], [27, 30]]), stk(C.brand, 3)])]);
    const lens = layer([gr([el([14, 14]), fl(C.white), stk(C.brand, 3.4)]), gr([sh([[5, 5], [11, 11]]), stk(C.brand, 3.6)])], { p: [34, 34, 0] });
    lens.ks.p = kf([[0, [22, 24, 0]], [24, [34, 22, 0]], [48, [36, 36, 0]]]);
    return comp('review', 60, [lens, doc]);
  },
  /** Resolved: circle then tick draw on. */
  resolved() {
    const ring = layer([gr([el([36, 36], [28, 28]), tm(0, kf([[0, 0], [24, 100]])), stk(C.success, 3.4)])]);
    const tick = layer([gr([sh([[19, 29], [25, 35], [37, 22]]), tm(0, kf([[18, 0], [38, 100]])), stk(C.success, 3.8)])]);
    return comp('resolved', 60, [tick, ring]);
  },
  /** Dismissed: circle with a slash drawing through it. */
  dismissed() {
    const ring = layer([gr([el([36, 36], [28, 28]), tm(0, kf([[0, 0], [24, 100]])), stk(C.grey, 3.4)])]);
    const slash = layer([gr([sh([[16, 40], [40, 16]]), tm(0, kf([[18, 0], [36, 100]])), stk(C.grey, 3.6)])]);
    return comp('dismissed', 60, [slash, ring]);
  },
  /** Unsafe advice: shield with an exclamation that pops in. */
  unsafe(tone) {
    const c = tone === 'light' ? C.white : C.error;
    const shield = layer([gr([sh([[28, 9], [44, 15], [44, 27], [40, 38], [28, 47], [16, 38], [12, 27], [12, 15]], true), fl(c, 14), stk(c, 3.2)])]);
    shield.ks.s = kf([[0, [86, 86, 100]], [18, [100, 100, 100]]]); shield.ks.a = val([28, 28, 0]); shield.ks.p = val([28, 28, 0]);
    const mark = layer([gr([sh([[28, 19], [28, 30]]), stk(c, 3.8)]), gr([el([4.6, 4.6], [28, 37]), fl(c)])], { a: [28, 28, 0], p: [28, 28, 0] });
    mark.ks.s = pop(14);
    return comp('unsafe', 60, [mark, shield]);
  },
  /** Empty search: a magnifier that looks left and right. */
  searchEmpty() {
    const lens = layer([gr([el([22, 22]), stk(C.brand, 3.6)]), gr([sh([[8, 8], [16, 16]]), stk(C.brand, 4)])], { p: [25, 25, 0] });
    lens.ks.p = kf([[0, [25, 25, 0]], [18, [19, 25, 0]], [40, [31, 25, 0]], [60, [25, 25, 0]]]);
    return comp('searchEmpty', 60, [lens]);
  },
  /** Saved: a white tick for the dark toast. */
  saved() {
    const tick = layer([gr([sh([[17, 29], [25, 37], [40, 20]]), tm(0, kf([[0, 0], [22, 100]])), stk([0.498, 0.878, 0.651], 4.4)])]);
    return comp('saved', 40, [tick]);
  },
  /** Copied: two sheets offset, the front one drops in. */
  copied() {
    const back = layer([gr([rc([20, 24], 4, [24, 24]), stk(C.brand, 3)])]);
    const front = layer([gr([rc([20, 24], 4, [32, 32]), fl(C.white), stk(C.brand, 3)])]);
    front.ks.p = kf([[0, [-6, -6, 0]], [16, [0, 0, 0]]]);
    return comp('copied', 40, [front, back]);
  },
};

// Report flag waving on its pole.
ANIMS.flag = () => {
  const cloth = layer([
    gr([sh([[18, 13], [30, 10], [41, 15], [41, 30], [30, 26], [18, 29]], true), fl(C.error, 85)], {
      p: [18, 20],
      a: [18, 20],
      s: kf([[0, [100, 100]], [30, [84, 104]], [60, [100, 100]]]),
      r: kf([[0, 0], [30, 4], [60, 0]]),
    }),
  ]);
  const pole = layer([gr([sh([[18, 11], [18, 46]]), stk(C.error, 3.5)])]);
  return comp('flag', 60, [pole, cloth]);
};

const mounted = new Set();

export const animation = (name, size = 28) =>
  `<span class="lottie" style="width:${size}px;height:${size}px;display:inline-block;flex:none" data-anim="${name}" aria-hidden="true"></span>`;

// Mounts every `data-anim` node under `root` and frees the ones no longer shown.
export function mountAnimations(root) {
  for (const entry of mounted) {
    if (!entry.node.isConnected) {
      entry.item.destroy();
      mounted.delete(entry);
    }
  }
  const still = prefersReducedMotion();
  root.querySelectorAll('[data-anim]:empty').forEach((node) => {
    const item = lottie.loadAnimation({
      container: node,
      renderer: 'svg',
      loop: false,
      autoplay: !still,
      animationData: ANIMS[node.dataset.anim](),
    });
    mounted.add({ node, item });
    if (still) item.addEventListener('DOMLoaded', () => item.goToAndStop(item.totalFrames - 1, true));
    else (node.closest('[data-replay]') ?? node).addEventListener('mouseenter', () => item.goToAndPlay(0, true));
  });
}
