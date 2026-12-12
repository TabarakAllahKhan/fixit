import { readdir, readFile } from 'node:fs/promises';
import { z } from 'zod';
import { EXPECTED_FILE, FIXTURE_DIR, INPUT_USD_PER_MILLION, MODEL_ID, OUTPUT_USD_PER_MILLION } from './config.js';
import type { PreparedImage } from './image.js';
import type { CallResult } from './request.js';
import { classify, validateBrand, validateModel } from './validate.js';

const fixtureSchema = z
  .object({
    file: z.string(),
    sha256: z.string().length(64),
    kind: z.enum(['real', 'derived', 'synthetic']),
    /** Physical sticker, or null for an image with no sticker. */
    sticker: z.string().nullable(),
    brand: z.string().nullable(),
    modelNumber: z.string().nullable(),
    acceptedModelVariations: z.array(z.string()),
    otherPrintedModels: z.array(z.string()),
    source: z.string(),
    measurable: z.boolean(),
    tesseract4c51619: z.object({ brand: z.string().nullable(), modelNumber: z.string().nullable(), seconds: z.number(), outcome: z.string() }).strict(),
  })
  .strict();
export type Fixture = z.infer<typeof fixtureSchema>;

export async function loadInventory(): Promise<Fixture[]> {
  return z.object({ fixtures: z.array(fixtureSchema) }).parse(JSON.parse(await readFile(EXPECTED_FILE, 'utf8'))).fixtures;
}

/** Image files present locally (the directory is git-ignored). */
export async function listImages(): Promise<string[]> {
  return (await readdir(FIXTURE_DIR)).filter((name) => /\.(png|jpe?g|webp)$/i.test(name)).sort();
}

export const estimatedCostUsd = (input: number, output: number) =>
  (input * INPUT_USD_PER_MILLION + output * OUTPUT_USD_PER_MILLION) / 1_000_000;

export function buildRecord(fixture: Fixture, image: PreparedImage, call: CallResult) {
  const field = (result: ReturnType<typeof validateBrand>, expected: string | null, variations: string[]) => ({
    expected,
    extracted: result.value,
    validation: result.status,
    reason: result.reason,
    outcome: classify(result, expected, variations),
  });
  const { extraction, usage } = call;
  return {
    fixture: fixture.file,
    model: MODEL_ID,
    brand: extraction ? field(validateBrand(extraction), fixture.brand, []) : null,
    modelNumber: extraction ? field(validateModel(extraction), fixture.modelNumber, fixture.acceptedModelVariations) : null,
    failure: call.failure,
    errorMessage: call.errorMessage,
    httpStatus: call.httpStatus,
    latencyMs: call.latencyMs,
    usage,
    estimatedCostUsd: usage ? estimatedCostUsd(usage.inputTokens, usage.outputTokens) : null,
    rateLimit: call.rateLimit,
    preparedImage: { width: image.width, height: image.height, bytes: image.bytes, sha256: image.preparedSha256, originalSha256: image.originalSha256 },
    tesseract4c51619: fixture.tesseract4c51619,
    rawOutput: call.rawOutput,
  };
}
