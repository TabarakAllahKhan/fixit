import sharp from 'sharp';

// Table-rule removal for the sticker OCR fallback. Ruled labels often defeat
// Tesseract because it reads the borders as part of the text. This finds long
// straight runs of ink and erases them. It knows nothing about brands, label
// layouts or positions; every size is a share of the image's long edge.

/** One byte per pixel: 1 where the image has ink, 0 elsewhere. */
export interface InkImage {
  ink: Uint8Array;
  width: number;
  height: number;
}

// A pixel is ink when it is this much darker than the mean of its surroundings,
// which copes with shadows and uneven light better than one global threshold.
const LOCAL_RADIUS_SHARE = 1 / 70;
const LOCAL_CONTRAST = 12;

// Tilt is corrected only when it is clear and moderate.
const MIN_SKEW_DEG = 1;
const MAX_SKEW_DEG = 10;
const SKEW_SEARCH_DEG = 15;
const SKEW_STEP_DEG = 0.5;

// Shortest straight run that is erased. Longer than the strokes of ordinary
// label text; large headline lettering may still lose strokes.
const MIN_HORIZONTAL_SHARE = 1 / 20;
const MIN_VERTICAL_SHARE = 1 / 22;
/** Rows (or columns) of slack, which absorbs small leftover tilt. */
const RUN_SLACK = 1;

// The image counts as a table only with this many clearly long horizontal rules.
const TABLE_RULE_SHARE = 1 / 8;
export const MIN_TABLE_RULES = 2;

/** Local-mean threshold using a summed-area table. */
export function inkMask(grey: Uint8Array, width: number, height: number): InkImage {
  const radius = Math.max(4, Math.round(Math.max(width, height) * LOCAL_RADIUS_SHARE));
  const stride = width + 1;
  // 255 * MAX pixels of the working image fits comfortably in 32 bits.
  const sum = new Uint32Array(stride * (height + 1));
  for (let y = 0; y < height; y++) {
    let row = 0;
    for (let x = 0; x < width; x++) {
      row += grey[y * width + x];
      sum[(y + 1) * stride + x + 1] = sum[y * stride + x + 1] + row;
    }
  }
  const ink = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) {
    const top = Math.max(0, y - radius) * stride;
    const bottom = Math.min(height, y + radius + 1) * stride;
    const rows = (bottom - top) / stride;
    for (let x = 0; x < width; x++) {
      const left = Math.max(0, x - radius);
      const right = Math.min(width, x + radius + 1);
      const total = sum[bottom + right] - sum[top + right] - sum[bottom + left] + sum[top + left];
      ink[y * width + x] = grey[y * width + x] < total / ((right - left) * rows) - LOCAL_CONTRAST ? 1 : 0;
    }
  }
  return { ink, width, height };
}

/** Tilt in degrees: the shear at which the rows of ink are most sharply separated. */
export function estimateSkew({ ink, width, height }: InkImage): number {
  const points: number[] = [];
  for (let y = 0; y < height; y += 2) {
    for (let x = 0; x < width; x += 2) if (ink[y * width + x]) points.push(x, y);
  }
  const histogram = new Float64Array(height + width);
  let best = 0;
  let bestScore = 0;
  for (let degrees = -SKEW_SEARCH_DEG; degrees <= SKEW_SEARCH_DEG; degrees += SKEW_STEP_DEG) {
    const slope = Math.tan((degrees * Math.PI) / 180);
    histogram.fill(0);
    for (let i = 0; i < points.length; i += 2) {
      // 3 px bins over un-rounded rows, so 0 degrees gets no sampling advantage.
      const bin = Math.floor((points[i + 1] + 0.37 - points[i] * slope + (width >> 1)) / 3);
      if (bin >= 0 && bin < histogram.length) histogram[bin]++;
    }
    let score = 0;
    for (const count of histogram) score += count * count;
    if (score > bestScore) {
      bestScore = score;
      best = degrees;
    }
  }
  return best;
}

/** Ink pixels lying on a straight run of at least `minLength`, horizontal or vertical. */
function longRuns({ ink, width, height }: InkImage, minLength: number, horizontal: boolean): Uint8Array {
  const along = horizontal ? width : height;
  const across = horizontal ? height : width;
  const alongStep = horizontal ? 1 : width;
  const acrossStep = horizontal ? width : 1;
  const marked = new Uint8Array(ink.length);
  for (let line = 0; line < across; line++) {
    let start = -1;
    for (let position = 0; position <= along; position++) {
      let on = false;
      for (let slack = -RUN_SLACK; !on && position < along && slack <= RUN_SLACK; slack++) {
        const near = line + slack;
        on = near >= 0 && near < across && ink[position * alongStep + near * acrossStep] === 1;
      }
      if (on) {
        if (start < 0) start = position;
        continue;
      }
      if (start >= 0 && position - start >= minLength) {
        for (let i = start; i < position; i++) {
          const index = i * alongStep + line * acrossStep;
          if (ink[index]) marked[index] = 1;
        }
      }
      start = -1;
    }
  }
  return marked;
}

/** Number of separate horizontal rules: groups of adjacent rows holding a very long run. */
export function countTableRules(image: InkImage): number {
  const long = longRuns(image, Math.round(Math.max(image.width, image.height) * TABLE_RULE_SHARE), true);
  let rules = 0;
  let previous = false;
  for (let y = 0; y < image.height; y++) {
    const current = long.subarray(y * image.width, (y + 1) * image.width).includes(1);
    if (current && !previous) rules++;
    previous = current;
  }
  return rules;
}

// A character stroke that crosses a horizontal rule has ink just above AND just
// below it. Those pixels are kept, so letters and "/" are not cut in two.
const MAX_RULE_THICKNESS_SHARE = 1 / 150;

function keepCrossingStrokes({ ink, width, height }: InkImage, horizontal: Uint8Array, vertical: Uint8Array): void {
  const maxThickness = Math.max(3, Math.round(Math.max(width, height) * MAX_RULE_THICKNESS_SHARE));
  for (let x = 0; x < width; x++) {
    for (let y = 0; y < height; y++) {
      if (!horizontal[y * width + x]) continue;
      let end = y;
      while (end + 1 < height && horizontal[(end + 1) * width + x]) end++;
      const above = y > 0 && ink[(y - 1) * width + x] && !vertical[(y - 1) * width + x];
      const below = end + 1 < height && ink[(end + 1) * width + x] && !vertical[(end + 1) * width + x];
      if (above && below && end - y < maxThickness) {
        for (let i = y; i <= end; i++) horizontal[i * width + x] = 0;
      }
      y = end;
    }
  }
}

/** The image without its long horizontal and vertical runs. */
export function removeRules(image: InkImage): InkImage {
  const edge = Math.max(image.width, image.height);
  const horizontal = longRuns(image, Math.round(edge * MIN_HORIZONTAL_SHARE), true);
  const vertical = longRuns(image, Math.round(edge * MIN_VERTICAL_SHARE), false);
  keepCrossingStrokes(image, horizontal, vertical);
  const ink = new Uint8Array(image.ink);
  for (let i = 0; i < ink.length; i++) if (horizontal[i] || vertical[i]) ink[i] = 0;
  return { ...image, ink };
}

/** Lets timers (the OCR deadline) run between the blocking pixel steps. */
const breathe = () => new Promise<void>((resolve) => setImmediate(resolve));

export interface CleanedTable {
  /** Single-channel black-on-white PNG. */
  png: Buffer;
  width: number;
  height: number;
}

/**
 * `source` (an upright greyscale image) straightened and with its table rules
 * removed, or null when it has no table structure or `stopped` becomes true
 * between steps.
 */
export async function cleanTableImage(source: Buffer, stopped: () => boolean): Promise<CleanedTable | null> {
  if (stopped()) return null;
  const decoded = await sharp(source).normalise().toColourspace('b-w').raw().toBuffer({ resolveWithObject: true });
  await breathe();
  if (stopped()) return null;
  let image = inkMask(decoded.data, decoded.info.width, decoded.info.height);
  await breathe();
  if (stopped()) return null;

  const skew = estimateSkew(image);
  if (Math.abs(skew) >= MIN_SKEW_DEG && Math.abs(skew) <= MAX_SKEW_DEG) {
    const { width, height } = decoded.info;
    const turned = await sharp(decoded.data, { raw: { width, height, channels: 1 } })
      .rotate(-skew, { background: '#ffffff' })
      .toColourspace('b-w')
      .raw()
      .toBuffer({ resolveWithObject: true });
    if (stopped()) return null;
    image = inkMask(turned.data, turned.info.width, turned.info.height);
  }
  await breathe();
  if (stopped() || countTableRules(image) < MIN_TABLE_RULES) return null;

  const cleaned = removeRules(image);
  await breathe();
  if (stopped()) return null;
  const { width, height } = cleaned;
  const pixels = Buffer.alloc(width * height);
  for (let i = 0; i < pixels.length; i++) pixels[i] = cleaned.ink[i] ? 0 : 255;
  const png = await sharp(pixels, { raw: { width, height, channels: 1 } }).toColourspace('b-w').png().toBuffer();
  return stopped() ? null : { png, width, height };
}
