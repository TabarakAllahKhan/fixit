// Run from fixit-backend/:
//   npx tsx tests/vision-poc/groq-sticker-poc.ts                                  dry run, no network
//   npx tsx tests/vision-poc/groq-sticker-poc.ts --live --authorize-nine-total   at most 9 real requests ever
//   npx tsx tests/vision-poc/groq-sticker-poc.ts --summary                        metrics from saved records
// This script never loads .env.
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { FIXTURE_DIR, IMAGE_TOKENS, LIVE_FIXTURES, MAX_REQUESTS, MODEL_ID, RESULTS_DIR } from './lib/config.js';
import { decideNext, loadState, saveState, withLock } from './lib/cooldown.js';
import { prepareImage, sha256 } from './lib/image.js';
import { buildRecord, listImages, loadInventory } from './lib/report.js';
import { buildRequest, callVision, createClient } from './lib/request.js';
import { metrics } from './lib/validate.js';
async function dryRun(): Promise<void> {
  const inventory = await loadInventory();
  const images = await listImages();
  const listed = new Set(inventory.map((fixture) => fixture.file));
  console.log(`DRY RUN (no network). ${images.length} image files, ${inventory.length} inventory entries.`);
  for (const name of images.filter((image) => !listed.has(image))) console.log(`NOT IN INVENTORY: ${name}`);
  for (const fixture of inventory) {
    const image = await prepareImage(join(FIXTURE_DIR, fixture.file));
    const match = image.originalSha256 === fixture.sha256 ? 'sha ok' : 'SHA MISMATCH';
    const live = (LIVE_FIXTURES as readonly string[]).includes(fixture.file) ? ' [live]' : '';
    console.log(
      `${fixture.file}${live}: ${fixture.kind}, expected ${fixture.brand ?? '-'} / ${fixture.modelNumber ?? '-'}, ` +
        `prepared ${image.width}x${image.height} ${image.bytes} B, ${match}`,
    );
  }
  const { messages, ...configuration } = buildRequest('data:image/jpeg;base64,');
  console.log('Request configuration:', JSON.stringify({ ...configuration, maxRetries: 0, timeoutMs: 30_000 }));
  console.log(`Estimated image tokens per request: ${IMAGE_TOKENS}`);
}

/** Sends one request. Returns false when no further request may be sent. */
async function sendNext(apiKey: string): Promise<boolean> {
  const state = await loadState(RESULTS_DIR);
  const decision = decideNext(state, Date.now());
  if (decision.action === 'REFUSE') {
    console.log(`No request sent: ${decision.reason}.`);
    return false;
  }
  if (decision.waitMs > 0) {
    console.log(`Cooldown: waiting ${Math.ceil(decision.waitMs / 1000)} s.`);
    await sleep(decision.waitMs + 1000);
  }

  const fixture = (await loadInventory()).find((entry) => entry.file === decision.fixture);
  if (!fixture || !fixture.measurable) throw new Error(`No verified ground truth for ${decision.fixture}`);
  const file = join(FIXTURE_DIR, fixture.file);
  const image = await prepareImage(file);
  if (image.originalSha256 !== fixture.sha256) throw new Error(`${fixture.file} differs from the inventory`);

  const entry = { fixture: fixture.file, startedAt: Date.now(), completedAt: null as number | null, status: 'STARTED' as 'STARTED' | 'SUCCEEDED' | 'FAILED', remainingTokens: null as number | null };
  state.requests.push(entry);
  await saveState(RESULTS_DIR, state);
  const number = state.requests.length;
  console.log(`Request ${number} of ${MAX_REQUESTS}: ${fixture.file} to ${MODEL_ID}`);

  const call = await callVision(createClient(apiKey), image.dataUrl);
  const record = buildRecord(fixture, image, call);
  const unsafe = [record.brand, record.modelNumber].some((field) => field?.outcome === 'FALSE_POSITIVE_ACCEPTED');
  const remaining = Number(call.rateLimit['x-ratelimit-remaining-tokens']);
  entry.completedAt = Date.now();
  entry.status = call.failure || unsafe ? 'FAILED' : 'SUCCEEDED';
  entry.remainingTokens = Number.isFinite(remaining) ? remaining : null;
  await saveState(RESULTS_DIR, state);
  await writeFile(join(RESULTS_DIR, `request-${number}.json`), JSON.stringify(record, null, 2), 'utf8');

  console.log(JSON.stringify(record, null, 2));
  if (sha256(await readFile(file)) !== fixture.sha256) throw new Error('Fixture changed on disk');
  if (entry.status === 'FAILED') {
    console.log(`STOP: ${call.failure ?? 'a wrong value passed validation'}. No further requests.`);
    return false;
  }
  return true;
}

/** Offline: metrics over the saved records, for all images and for real stickers only. */
async function summary(): Promise<void> {
  const inventory = await loadInventory();
  const files = (await readdir(RESULTS_DIR)).filter((name) => /^request-\d+\.json$/.test(name));
  const records = await Promise.all(
    files.map(async (name) => JSON.parse(await readFile(join(RESULTS_DIR, name), 'utf8')) as ReturnType<typeof buildRecord>),
  );
  const real = new Set(inventory.filter((fixture) => fixture.kind === 'real').map((fixture) => fixture.file));
  const report = (label: string, set: typeof records) => {
    for (const field of ['brand', 'modelNumber'] as const) {
      const rows = set.flatMap((record) => {
        const result = record[field];
        return result ? [{ outcome: result.outcome, hasValue: result.expected !== null }] : [];
      });
      console.log(label, field, JSON.stringify(metrics(rows)));
    }
  };
  report(`all images (${records.length})`, records);
  report('real stickers only', records.filter((record) => real.has(record.fixture)));
  const sum = (read: (record: (typeof records)[number]) => number) => records.reduce((total, record) => total + read(record), 0);
  const latencies = records.map((record) => record.latencyMs).sort((a, b) => a - b);
  console.log(
    JSON.stringify({
      inputTokens: sum((r) => r.usage?.inputTokens ?? 0),
      outputTokens: sum((r) => r.usage?.outputTokens ?? 0),
      estimatedCostUsd: sum((r) => r.estimatedCostUsd ?? 0),
      latencyMs: { min: latencies[0], median: latencies[Math.floor(latencies.length / 2)], max: latencies.at(-1) },
    }),
  );
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  if (args.includes('--summary')) return summary();
  if (!args.includes('--live')) return dryRun();
  if (!args.includes('--authorize-nine-total')) {
    throw new Error('Refusing live mode without --authorize-nine-total.');
  }
  // Checked before any state is written, so a missing key costs no budget.
  const apiKey = process.env.GROQ_API_KEY?.trim();
  if (!apiKey) throw new Error('GROQ_API_KEY is not set in this terminal. No request sent.');
  await withLock(RESULTS_DIR, async () => {
    // Sequential; ends at the first failure, unsafe result or exhausted budget.
    while (await sendNext(apiKey));
  });
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : 'Unknown error');
  process.exitCode = 1;
});
