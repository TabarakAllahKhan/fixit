import { describe, expect, it } from 'vitest';
import {
  AUTO_CAPTURE,
  createStabilityTracker,
  evaluateSample,
  guideRect,
  mlKitRotationDegrees,
  photoUriFromPath,
  sampleSignature,
  uprightToBuffer,
  type Rect,
  type TextLineBox,
} from './sticker-autocapture';

const guide: Rect = { x: 40, y: 200, w: 300, h: 188 };

const line = (text: string, x: number, y: number, w = 200, h = 20, px = 30): TextLineBox => ({ text, x, y, w, h, px });

/** A well framed sticker, optionally shifted. */
const sticker = (dx = 0, dy = 0): TextLineBox[] => [
  line('MODEL: WF80T4000', 90 + dx, 270 + dy),
  line('SAMSUNG ELECTRONICS', 90 + dx, 300 + dy),
];

const good = (dx = 0) => evaluateSample(sticker(dx), 120, guide);

describe('frame geometry', () => {
  it('turns orientations the way the OCR plugin does', () => {
    expect(['up', 'right', 'down', 'left'].map(mlKitRotationDegrees)).toEqual([0, 270, 180, 90]);
  });

  it('maps upright points back onto the pixel buffer', () => {
    // 1280×720 buffer. Upright is 720×1280 for a quarter turn.
    expect(uprightToBuffer(10, 20, 0, 1280, 720)).toEqual({ x: 10, y: 20 });
    expect(uprightToBuffer(0, 0, 90, 1280, 720)).toEqual({ x: 0, y: 720 });
    expect(uprightToBuffer(720, 1280, 90, 1280, 720)).toEqual({ x: 1280, y: 0 });
    expect(uprightToBuffer(0, 0, 270, 1280, 720)).toEqual({ x: 1280, y: 0 });
    expect(uprightToBuffer(720, 1280, 270, 1280, 720)).toEqual({ x: 0, y: 720 });
    expect(uprightToBuffer(10, 20, 180, 1280, 720)).toEqual({ x: 1270, y: 700 });
  });

  it('centres the guide in the free area and shrinks it to fit', () => {
    expect(guideRect(375, 200, 300)).toEqual({ x: 40, y: 257.8125, w: 295, h: 184.375 });
    expect(guideRect(375, 200, 100)).toMatchObject({ w: 160, h: 100, y: 200 });
  });

  it('prefixes a capture path only when needed', () => {
    expect(photoUriFromPath('/data/a.jpg')).toBe('file:///data/a.jpg');
    expect(photoUriFromPath('file:///data/a.jpg')).toBe('file:///data/a.jpg');
  });
});

describe('evaluateSample', () => {
  const kind = (lines: TextLineBox[], luma: number | null = 120) => evaluateSample(lines, luma, guide).guidance;

  it('accepts a framed, readable sticker', () => {
    expect(kind(sticker())).toBe('good');
  });

  it('asks to point at the sticker when there is no usable text', () => {
    expect(kind([])).toBe('search');
    expect(kind([line('HELLO WORLD THERE', 90, 270), line('NO NUMBERS HERE', 90, 300)])).toBe('search');
  });

  it('asks to move closer only when the text is too small', () => {
    expect(kind([line('AB12', 180, 290, 30, 6, 8)])).toBe('closer');
    expect(kind(sticker().map((l) => ({ ...l, px: 10 })))).toBe('closer');
  });

  it('asks to move back when the text spills off both sides of the screen', () => {
    expect(kind(sticker().map((l) => ({ ...l, x: -40, w: 460 })))).toBe('back');
  });

  it('asks to centre a sticker that leaves the screen or is far from the frame', () => {
    expect(kind(sticker(140))).toBe('center');
    expect(kind(sticker(-120))).toBe('center');
    expect(kind(sticker(0, 300))).toBe('center');
  });

  it('blames lighting only when the text is not already good', () => {
    expect(kind([], 20)).toBe('dark');
    expect(kind(sticker(), 20)).toBe('good');
    expect(kind([], null)).toBe('search');
  });
});

describe('tolerance', () => {
  const evaluate = (lines: TextLineBox[], holding = false) =>
    evaluateSample(lines, 120, guide, AUTO_CAPTURE, holding).guidance;

  it('accepts readable text whatever its position and width', () => {
    expect(evaluate(sticker(100))).toBe('good');
    expect(evaluate(sticker(0, -90))).toBe('good');
    expect(evaluate(sticker(0, 90))).toBe('good');
    expect(evaluate(sticker().map((l) => ({ ...l, x: 150, w: 70 })))).toBe('good');
    expect(evaluate(sticker().map((l) => ({ ...l, x: 10, w: 360 })))).toBe('good');
  });

  it('keeps an accepted framing that drifts past the entry limits', () => {
    for (const lines of [sticker(110), sticker().map((l) => ({ ...l, px: 12 }))]) {
      expect(evaluate(lines)).not.toBe('good');
      expect(evaluate(lines, true)).toBe('good');
    }
  });

  it('still rejects unreadable or cut-off text while holding', () => {
    expect(evaluate([line('MODEL: WF80T4000', 90, 270)], true)).not.toBe('good');
    expect(evaluate(sticker().map((l) => ({ ...l, px: 9 })), true)).toBe('closer');
    expect(evaluate(sticker(150), true)).toBe('center');
  });
});

describe('shown guidance', () => {
  it('changes only when a different instruction persists', () => {
    const tracker = createStabilityTracker();
    expect(tracker.show('closer', 0)).toBe('closer');
    expect(tracker.show('center', 150)).toBe('closer');
    expect(tracker.show('closer', 300)).toBe('closer');
    expect(tracker.show('back', 450)).toBe('closer');
    expect(tracker.show('back', 1349)).toBe('closer');
    expect(tracker.show('back', 1350)).toBe('back');
  });

  it('shows "hold steady" at once and starts over after a reset', () => {
    const tracker = createStabilityTracker();
    tracker.show('closer', 0);
    expect(tracker.show('steady', 150)).toBe('steady');
    expect(tracker.show('center', 300)).toBe('steady');
    tracker.reset(400);
    expect(tracker.show('center', 500)).toBe('center');
  });
});

describe('stability tracker', () => {
  /** Distinct recognitions of a steady sticker: a sub-pixel jitter each time. */
  function run(tracker: ReturnType<typeof createStabilityTracker>, times: number[]) {
    return times.map((t) => tracker.step(good(), `s${t}`, guide.w, t));
  }

  it('captures once after enough time and recognitions, then stays quiet', () => {
    const tracker = createStabilityTracker();
    expect(run(tracker, [0, 300, 600, 900, 1200])).toEqual([
      'steadying',
      'steadying',
      'capture',
      'searching',
      'searching',
    ]);
  });

  it('does not count a repeated recognition', () => {
    const tracker = createStabilityTracker();
    const signature = sampleSignature(sticker());
    expect(tracker.step(good(), signature, guide.w, 0)).toBe('steadying');
    for (let t = 150; t <= 900; t += 150) expect(tracker.step(good(), signature, guide.w, t)).toBeNull();
  });

  it('needs the minimum number of recognitions, not only time', () => {
    const tracker = createStabilityTracker();
    expect(run(tracker, [0, 900])).toEqual(['steadying', 'steadying']);
  });

  const gone = () => evaluateSample([], 120, guide);

  it('keeps its progress through a short shake or a poor recognition', () => {
    const tracker = createStabilityTracker();
    run(tracker, [0, 150]);
    expect(tracker.step(good(50), 'jolt', guide.w, 300)).toBe('steadying');
    expect(tracker.holding()).toBe(true);
    expect(run(tracker, [450])).toEqual(['steadying']);
    expect(tracker.step(gone(), 'blink', guide.w, 550)).toBe('steadying');
    expect(run(tracker, [600])).toEqual(['capture']);
  });

  it('captures with ordinary hand tremor', () => {
    const tracker = createStabilityTracker();
    const phases = [0, 20, -5, 18, 0].map((dx, i) => tracker.step(good(dx), `t${i}`, guide.w, i * 200));
    expect(phases).toContain('capture');
  });

  it('does not treat a missed line as movement', () => {
    const tracker = createStabilityTracker();
    const full = [...sticker(), line('SERIAL 0ABC123456 MADE IN KOREA', 40, 330, 300)];
    tracker.step(evaluateSample(full, 120, guide), 'a', guide.w, 0);
    tracker.step(good(), 'b', guide.w, 300);
    expect(tracker.step(evaluateSample(full, 120, guide), 'c', guide.w, 600)).toBe('capture');
  });

  it('never captures while the phone keeps moving', () => {
    const tracker = createStabilityTracker();
    const phases = [-80, -30, 30, 80, 30, -30, -80, -30, 30].map((dx, i) =>
      tracker.step(good(dx), `m${i}`, guide.w, i * 300),
    );
    expect(phases).not.toContain('capture');
  });

  it('starts again when the framing stays bad', () => {
    const tracker = createStabilityTracker();
    run(tracker, [0, 150]);
    expect(tracker.step(gone(), 'gone1', guide.w, 300)).toBe('steadying');
    expect(tracker.step(gone(), 'gone2', guide.w, 900)).toBe('searching');
    expect(run(tracker, [1050, 1350, 1650])).toEqual(['steadying', 'steadying', 'capture']);
  });

  it('does not count a long lapse as steady time', () => {
    const tracker = createStabilityTracker();
    run(tracker, [0, 150]);
    tracker.step(gone(), '', guide.w, 300);
    expect(run(tracker, [1000])).toEqual(['steadying']);
  });

  it('expires once when recognitions stop', () => {
    const tracker = createStabilityTracker();
    run(tracker, [0, 300]);
    expect(tracker.expire(300 + AUTO_CAPTURE.STALE_MS)).toBe(false);
    expect(tracker.expire(301 + AUTO_CAPTURE.STALE_MS)).toBe(true);
    expect(tracker.expire(5000)).toBe(false);
    expect(run(tracker, [5000, 5300])).toEqual(['steadying', 'steadying']);
  });

  it('holds capture back after a reset', () => {
    const tracker = createStabilityTracker();
    tracker.reset(0);
    expect(run(tracker, [0, 300, 600, 900, 1200])).not.toContain('capture');
    expect(tracker.step(good(), 'armed', guide.w, 1500)).toBe('capture');
  });
});
