// Pure logic of the scan screen's auto-capture: frame geometry, what to tell the
// user, and when the sticker has been steady long enough to photograph. No
// react-native imports, so it runs under Vitest. Functions marked 'worklet' also
// run on the camera's frame thread.

export const AUTO_CAPTURE = {
  /** How often the frame thread reports the latest recognition. */
  ANALYSIS_INTERVAL_MS: 150,
  /** Alphanumeric characters that must be inside the guide. */
  MIN_CHARS: 10,
  MIN_LINES: 2,
  /**
   * Median text line height, in analysis-frame pixels (1280×720 frame). The
   * only size demand: readable text is accepted wherever it sits in the frame.
   */
  MIN_LINE_HEIGHT_PX: 13,
  /** How far past a screen side text may reach before it counts as cut off, of the guide width. */
  EDGE_TOLERANCE: 0.05,
  /** A line belongs to the sticker if its centre is in the guide grown by this. */
  INCLUDE_MARGIN: 0.35,
  /**
   * Hysteresis: the looser limits that apply once a framing has been accepted,
   * so a sticker sitting near a limit does not flip in and out. How much text
   * must be read is the same either way.
   */
  HOLD: {
    MIN_LINE_HEIGHT_PX: 11,
    EDGE_TOLERANCE: 0.1,
    INCLUDE_MARGIN: 0.5,
  },
  /** Allowed movement / width change between recognitions, of the guide width. */
  MAX_DRIFT: 0.12,
  MAX_SIZE_CHANGE: 0.25,
  /** Bad framing or a jump shorter than this keeps the progress. */
  GRACE_MS: 600,
  STABLE_MS: 600,
  MIN_STABLE_SAMPLES: 3,
  /** A different instruction must persist this long to replace the shown one. */
  GUIDANCE_CONFIRM_MS: 900,
  /** No new recognition for this long: forget the progress. */
  STALE_MS: 1000,
  /** Mean brightness (0–255) under which lighting is blamed. */
  DARK_LUMA: 55,
  /** No auto-capture for this long after returning to the camera. */
  REARM_DELAY_MS: 1500,
};

export type AutoCaptureConfig = typeof AUTO_CAPTURE;

export interface Point {
  x: number;
  y: number;
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** A recognised text line: its box in preview (view) coordinates. */
export interface TextLineBox extends Rect {
  text: string;
  /** Line height in analysis-frame pixels. */
  px: number;
}

export type GuidanceKind = 'search' | 'closer' | 'back' | 'center' | 'dark' | 'good';

export const GUIDANCE_TEXT: Record<GuidanceKind | 'steady', string> = {
  search: 'Point the camera at the model sticker.',
  closer: 'Move closer to the sticker.',
  back: 'Move slightly back.',
  center: 'Keep the sticker inside the frame.',
  dark: 'Improve the lighting.',
  good: 'Hold steady.',
  steady: 'Hold steady.',
};

export interface Evaluation {
  guidance: GuidanceKind;
  /** Union of the lines inside the guide. */
  box: Rect | null;
  lines: readonly TextLineBox[];
  coverage: number;
  linePx: number;
  offset: number;
  luma: number | null;
}

/** The clockwise turn the OCR plugin gives ML Kit for a frame orientation. */
export function mlKitRotationDegrees(orientation: string): number {
  'worklet';
  if (orientation === 'right') return 270;
  if (orientation === 'left') return 90;
  if (orientation === 'down') return 180;
  return 0;
}

/**
 * ML Kit reports boxes on the upright image; this returns the same point on the
 * frame's own pixel buffer (`width` × `height`), which VisionCamera can convert
 * to preview coordinates.
 */
export function uprightToBuffer(x: number, y: number, rotation: number, width: number, height: number): Point {
  'worklet';
  if (rotation === 90) return { x: y, y: height - x };
  if (rotation === 180) return { x: width - x, y: height - y };
  if (rotation === 270) return { x: width - y, y: x };
  return { x, y };
}

/** The viewfinder: centred in the free area between the top and bottom controls. */
export function guideRect(viewWidth: number, areaY: number, areaHeight: number): Rect {
  const w = Math.max(0, Math.min(viewWidth - 80, areaHeight * 1.6));
  const h = w / 1.6;
  return { x: (viewWidth - w) / 2, y: areaY + (areaHeight - h) / 2, w, h };
}

/**
 * ML Kit hands back its last result again until it finishes another frame. Two
 * reports with the same text in exactly the same place are that same result.
 */
export function sampleSignature(lines: readonly TextLineBox[]): string {
  return lines.map((l) => `${l.text}@${l.x.toFixed(2)},${l.y.toFixed(2)},${l.w.toFixed(2)},${l.h.toFixed(2)}`).join('|');
}

function union(lines: readonly TextLineBox[]): Rect {
  const x = Math.min(...lines.map((l) => l.x));
  const y = Math.min(...lines.map((l) => l.y));
  return {
    x,
    y,
    w: Math.max(...lines.map((l) => l.x + l.w)) - x,
    h: Math.max(...lines.map((l) => l.y + l.h)) - y,
  };
}

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}

/** A label-like token, e.g. part of a model or serial number. Not brand-specific. */
function hasCodeToken(lines: readonly TextLineBox[]): boolean {
  return lines.some((l) => (l.text.match(/[A-Z0-9/-]{4,}/gi) ?? []).some((token) => /\d/.test(token)));
}

function charCount(lines: readonly TextLineBox[]): number {
  return lines.reduce((sum, l) => sum + l.text.replace(/[^a-z0-9]/gi, '').length, 0);
}

function isReadable(lines: readonly TextLineBox[], cfg: AutoCaptureConfig): boolean {
  return lines.length >= cfg.MIN_LINES && charCount(lines) >= cfg.MIN_CHARS && hasCodeToken(lines);
}

export function evaluateSample(
  lines: readonly TextLineBox[],
  luma: number | null,
  guide: Rect,
  cfg: AutoCaptureConfig = AUTO_CAPTURE,
  holding = false,
): Evaluation {
  const limits = holding ? { ...cfg, ...cfg.HOLD } : cfg;
  const marginX = guide.w * limits.INCLUDE_MARGIN;
  const marginY = guide.h * limits.INCLUDE_MARGIN;
  const inside = lines.filter((l) => {
    const cx = l.x + l.w / 2;
    const cy = l.y + l.h / 2;
    return (
      cx >= guide.x - marginX &&
      cx <= guide.x + guide.w + marginX &&
      cy >= guide.y - marginY &&
      cy <= guide.y + guide.h + marginY
    );
  });

  const box = inside.length > 0 ? union(inside) : null;
  const coverage = box ? box.w / guide.w : 0;
  const linePx = median(inside.map((l) => l.px));
  const offsetX = box ? Math.abs(box.x + box.w / 2 - (guide.x + guide.w / 2)) / guide.w : 0;
  const offsetY = box ? Math.abs(box.y + box.h / 2 - (guide.y + guide.h / 2)) / guide.h : 0;
  const offset = Math.max(offsetX, offsetY);

  function position(): GuidanceKind {
    if (!box || !isReadable(inside, cfg)) {
      // Readable text exists, just not in the frame.
      if (isReadable(lines, cfg)) return 'center';
      return inside.length > 0 && linePx < limits.MIN_LINE_HEIGHT_PX ? 'closer' : 'search';
    }
    // The preview is centred on the guide, so this is the screen's width. The
    // photo is the whole frame: only text leaving the screen is a problem.
    const slack = guide.w * limits.EDGE_TOLERANCE;
    const left = box.x < -slack;
    const right = box.x + box.w > guide.x * 2 + guide.w + slack;
    if (left && right) return 'back';
    if (left || right) return 'center';
    if (linePx < limits.MIN_LINE_HEIGHT_PX) return 'closer';
    return 'good';
  }

  let guidance = position();
  // Lighting is only blamed when the text is not good enough anyway, so a sticker
  // that reads well is never held back by a dark surround.
  if (guidance !== 'good' && luma !== null && luma < cfg.DARK_LUMA) guidance = 'dark';

  return { guidance, box, lines: inside, coverage, linePx, offset, luma };
}

/**
 * How far the text moved between two recognitions. Lines read both times are
 * compared, because a line missed by one of them shifts the overall box without
 * the phone moving. Null when no line was read both times.
 */
function lineShift(before: readonly TextLineBox[], after: readonly TextLineBox[]): number | null {
  const shifts: number[] = [];
  for (const b of after) {
    const a = before.find((l) => l.text === b.text);
    if (a) shifts.push(Math.hypot(b.x + b.w / 2 - (a.x + a.w / 2), b.y + b.h / 2 - (a.y + a.h / 2)));
  }
  return shifts.length > 0 ? median(shifts) : null;
}

export type CapturePhase = 'searching' | 'steadying' | 'capture';

/**
 * Turns a stream of evaluations into one 'capture' signal: roughly the same
 * framing, confirmed by distinct recognitions, for `STABLE_MS`. Lapses shorter
 * than `GRACE_MS` are ignored. After firing it stays quiet until `reset`. It
 * also keeps the shown instruction from changing on every recognition.
 */
export function createStabilityTracker(cfg: AutoCaptureConfig = AUTO_CAPTURE) {
  let since: number | null = null;
  let count = 0;
  let previous: Evaluation | null = null;
  let signature: string | null = null;
  let freshAt: number | null = null;
  let armedAt = Number.NEGATIVE_INFINITY;
  let fired = false;
  let phase: CapturePhase = 'searching';
  let lapsedAt: number | null = null;
  let shown: GuidanceKind | 'steady' | null = null;
  let pending: { kind: GuidanceKind; since: number } | null = null;

  function clear(): void {
    lapsedAt = null;
    since = null;
    count = 0;
    previous = null;
    phase = 'searching';
  }

  return {
    /** Returns null for a repeat of the last recognition, which confirms nothing. */
    step(evaluation: Evaluation, nextSignature: string, guideWidth: number, now: number): CapturePhase | null {
      if (nextSignature === signature) return null;
      signature = nextSignature;
      if (freshAt !== null && now - freshAt > cfg.STALE_MS) clear();
      freshAt = now;

      const box = evaluation.box;
      if (fired) {
        clear();
        return phase;
      }
      const good = evaluation.guidance === 'good' && box !== null;
      let moved = false;
      if (good && previous?.box) {
        const shift = lineShift(previous.lines, evaluation.lines);
        const last = previous.box;
        moved =
          shift !== null
            ? shift > guideWidth * cfg.MAX_DRIFT
            : Math.hypot(box.x + box.w / 2 - (last.x + last.w / 2), box.y + box.h / 2 - (last.y + last.h / 2)) >
                guideWidth * cfg.MAX_DRIFT || Math.abs(box.w - last.w) > guideWidth * cfg.MAX_SIZE_CHANGE;
      }

      // A shake or one poor recognition: keep the progress, but never capture on it.
      if (!good || moved) {
        lapsedAt ??= now;
        if (now - lapsedAt < cfg.GRACE_MS) return phase;
        clear();
        if (!good) return phase;
      } else if (lapsedAt !== null && now - lapsedAt > cfg.GRACE_MS) {
        clear();
      }
      lapsedAt = null;
      previous = evaluation;
      since ??= now;
      count += 1;
      phase = 'steadying';

      if (count >= cfg.MIN_STABLE_SAMPLES && now - since >= cfg.STABLE_MS && now - armedAt >= cfg.REARM_DELAY_MS) {
        fired = true;
        phase = 'capture';
      }
      return phase;
    },

    /** A framing is accepted: judge the next recognition by the `HOLD` limits. */
    holding(): boolean {
      return phase === 'steadying';
    },

    /**
     * The instruction to display. "Hold steady" and the first instruction show at
     * once; any other change must persist for `GUIDANCE_CONFIRM_MS`.
     */
    show(kind: GuidanceKind | 'steady', now: number): GuidanceKind | 'steady' {
      if (kind === 'steady' || kind === shown || shown === null) {
        shown = kind;
        pending = null;
        return kind;
      }
      if (pending?.kind !== kind) pending = { kind, since: now };
      if (now - pending.since >= cfg.GUIDANCE_CONFIRM_MS) {
        shown = kind;
        pending = null;
      }
      return shown;
    },

    /** True once when recognitions have stopped arriving: the guidance is out of date. */
    expire(now: number): boolean {
      if (freshAt === null || now - freshAt <= cfg.STALE_MS) return false;
      freshAt = null;
      clear();
      shown = 'search';
      pending = null;
      return true;
    },

    /**
     * Start over, holding capture back for `REARM_DELAY_MS`. The last signature
     * is kept, so a result left over from before cannot count.
     */
    reset(now: number): void {
      clear();
      freshAt = null;
      fired = false;
      armedAt = now;
      shown = null;
      pending = null;
    },
  };
}

export function photoUriFromPath(path: string): string {
  return path.startsWith('file://') ? path : `file://${path}`;
}
