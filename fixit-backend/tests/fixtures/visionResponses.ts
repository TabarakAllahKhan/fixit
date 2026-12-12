// Stubbed Groq Vision HTTP responses for the sticker OCR tests.
import type { Extraction } from '../../src/services/sticker-vision.js';

export const extraction = (overrides: Partial<Extraction> = {}): Extraction => ({
  brand: 'SAMSUNG',
  brandEvidence: 'SAMSUNG',
  brandLegibility: 'clear',
  modelNumber: 'RT21M6215SG/AA',
  modelEvidence: 'MODEL CODE : RT21M6215SG/AA',
  modelLegibility: 'clear',
  modelAlternatives: [],
  ...overrides,
});

export const jsonResponse = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

/** A 200 completion whose message is `content` (an object is sent as JSON). */
export const completion = (content: string | Extraction, finishReason = 'stop') =>
  jsonResponse(200, {
    id: 'x',
    object: 'chat.completion',
    created: 0,
    model: 'qwen/qwen3.8-27b',
    choices: [
      {
        index: 0,
        finish_reason: finishReason,
        message: { role: 'assistant', content: typeof content === 'string' ? content : JSON.stringify(content) },
      },
    ],
    usage: { prompt_tokens: 2500, completion_tokens: 100, total_tokens: 2600 },
  });
