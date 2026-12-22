import { env } from '../../../config/env.js';
import { diagnosisToolSpecs } from '../tool-definitions.js';
import type { AiProvider, PreparedTools } from '../types.js';
import { createGeminiProvider } from './gemini.js';
import { createOpenAiProvider } from './openai.js';

// One provider per deployment, chosen by AI_PROVIDER. Built once at load, so a
// tool schema the provider cannot accept fails startup rather than a user's turn.
const PROVIDERS: Record<typeof env.AI_PROVIDER, () => AiProvider> = {
  gemini: createGeminiProvider,
  openai: createOpenAiProvider,
};
const provider = PROVIDERS[env.AI_PROVIDER]();
const diagnosisTools = provider.prepareTools(diagnosisToolSpecs);

export function getAiProvider(): AiProvider {
  return provider;
}

export function getDiagnosisTools(): PreparedTools {
  return diagnosisTools;
}
