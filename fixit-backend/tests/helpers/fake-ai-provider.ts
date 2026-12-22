// A fake AiProvider for tests of the shared layer. It stands in for the Gemini
// adapter module, so the orchestrator and provider registry stay real and no
// test depends on a provider's wire format.
import type { AiProvider, ModelResponse, ToolCall } from '../../src/services/ai/types.js';

export function fakeGeminiModule(generate: AiProvider['generate']) {
  return {
    createGeminiProvider: (): AiProvider => ({
      name: 'gemini',
      model: 'fake-model',
      prepareTools: (specs) => ({ provider: 'gemini', data: specs }),
      generate,
    }),
  };
}

export function modelResponse(calls: ToolCall[], finishReason?: string): ModelResponse {
  return {
    calls,
    text: '',
    continuation: { provider: 'gemini', data: calls },
    ...(finishReason ? { finishReason } : {}),
  };
}

export function toolCallResponse(name: string, args: unknown, id = 'call-1', finishReason?: string): ModelResponse {
  return modelResponse([{ id, name, arguments: args }], finishReason);
}
