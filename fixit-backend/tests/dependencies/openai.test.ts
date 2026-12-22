import { describe, expect, it } from 'vitest';
import OpenAI from 'openai';

// Verifies only that the ESM build imports and the client constructs under the
// project's module settings. No request is made and no live key is used.
describe('openai dependency', () => {
  it('imports and constructs a client with a dummy key', () => {
    const client = new OpenAI({ apiKey: 'sk-test-dummy-openai-key' });

    expect(client).toBeInstanceOf(OpenAI);
    expect(typeof client.responses.create).toBe('function');
  });
});
