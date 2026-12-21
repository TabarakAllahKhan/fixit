// Provider-neutral contracts for diagnosis tool calling. No provider SDK types
// or wire formats belong here; each adapter translates to and from these.

export type AiProviderName = 'gemini' | 'openai';

export type JsonSchema = Record<string, unknown>;

export type ToolSpec = { name: string; description: string; parameters: JsonSchema };

// `arguments` is an object or a JSON string, depending on the provider.
export type ToolCall = { id: string; name: string; arguments: unknown };

export type ToolChoice = { mode: 'any' } | { mode: 'specific'; name: string };

// Opaque: only the adapter that produced it reads it. Valid within one turn only.
export type ProviderContinuation = { readonly provider: AiProviderName; readonly data: unknown };

// Tool specs already converted to one provider's format. Opaque in the same way.
export type PreparedTools = { readonly provider: AiProviderName; readonly data: unknown };

export type ConversationItem =
  | { kind: 'user_text'; text: string }
  | { kind: 'assistant_text'; text: string }
  | { kind: 'assistant_turn'; calls: ToolCall[]; text: string; continuation: ProviderContinuation }
  | { kind: 'tool_result'; callId: string; name: string; output: string };

export type ModelRequest = {
  system: string;
  items: readonly ConversationItem[];
  tools: PreparedTools;
  toolChoice: ToolChoice;
};

export type ModelResponse = {
  calls: ToolCall[];
  text: string;
  continuation: ProviderContinuation;
  finishReason?: string;
};

export interface AiProvider {
  readonly name: AiProviderName;
  readonly model: string;
  /** Converts to the provider's schema format once. Throws SchemaIncompatibleError. */
  prepareTools(specs: readonly ToolSpec[]): PreparedTools;
  /** Throws HttpError with the existing AI_* codes, or ForcedToolNotCalledError. */
  generate(request: ModelRequest, diagnostics?: { round: number }): Promise<ModelResponse>;
}
