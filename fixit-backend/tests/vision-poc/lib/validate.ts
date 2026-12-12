// Evaluation scoring. The validation itself lives in the backend and is
// re-exported here.
import { normalize, type FieldResult } from '../../../src/services/sticker-vision.js';

export {
  modelShapeProblem,
  normalize,
  validateBrand,
  validateModel,
  type FieldResult,
  type FieldStatus,
} from '../../../src/services/sticker-vision.js';

export type Outcome =
  | 'CORRECT'
  | 'CORRECT_UNCONFIRMED'
  | 'CORRECT_ABSTENTION'
  | 'MISSED'
  | 'FALSE_POSITIVE_CAUGHT'
  | 'FALSE_POSITIVE_ACCEPTED';

/** `expected` null means nothing is readable for this field. */
export function classify(result: FieldResult, expected: string | null, variations: readonly string[] = []): Outcome {
  if (result.value === null) return expected === null ? 'CORRECT_ABSTENTION' : 'MISSED';
  const matches = expected !== null && [expected, ...variations].some((item) => normalize(item) === result.value);
  if (result.status === 'CONFIRMED') return matches ? 'CORRECT' : 'FALSE_POSITIVE_ACCEPTED';
  return matches ? 'CORRECT_UNCONFIRMED' : 'FALSE_POSITIVE_CAUGHT';
}

export interface Metrics {
  total: number;
  /** Confirmed and exact, over fields that have a value to read. */
  exactAccuracy: number | null;
  /** Exact value returned, confirmed or not, over fields that have a value. */
  rawExactAccuracy: number | null;
  abstentionRate: number | null;
  missedRate: number | null;
  falsePositiveAcceptedRate: number | null;
  falsePositiveCaughtRate: number | null;
}

export function metrics(rows: { outcome: Outcome; hasValue: boolean }[]): Metrics {
  const count = (...outcomes: Outcome[]) => rows.filter((row) => outcomes.includes(row.outcome)).length;
  const readable = rows.filter((row) => row.hasValue).length;
  const rate = (n: number, of: number) => (of === 0 ? null : n / of);
  return {
    total: rows.length,
    exactAccuracy: rate(count('CORRECT'), readable),
    rawExactAccuracy: rate(count('CORRECT', 'CORRECT_UNCONFIRMED'), readable),
    abstentionRate: rate(count('MISSED', 'CORRECT_ABSTENTION'), rows.length),
    missedRate: rate(count('MISSED'), readable),
    falsePositiveAcceptedRate: rate(count('FALSE_POSITIVE_ACCEPTED'), rows.length),
    falsePositiveCaughtRate: rate(count('FALSE_POSITIVE_CAUGHT'), rows.length),
  };
}
