/**
 * Thin LLM wrapper used by sub-agents.
 *
 * Two modes:
 *   - "live": calls the Claude Messages API (structured outputs via
 *     output_config.format; adaptive thinking where requested).
 *   - "mock": returns a deterministic value from a per-call `mock()` function
 *     co-located with each agent. Used when ANTHROPIC_API_KEY is absent or
 *     PV_LLM_MODE=mock — so the pipeline, CLI, and e2e suite run offline and
 *     deterministically. Model choice is unchanged; only the completion source
 *     differs.
 *
 * Model IDs come from @pv/shared (never hardcode a model string in an agent).
 */
import Anthropic from '@anthropic-ai/sdk';
import { MAX_TOKENS, redactPhi, type ModelId } from '@pv/shared';
import { z } from 'zod';
import { zodToJsonSchema } from 'zod-to-json-schema';
import {
  HELICONE_BASE_URL,
  heliconeAuthHeaders,
  heliconeEnabled,
  heliconeSessionHeaders,
  currentAgentName,
  currentCaseId,
  recordGeneration,
} from './observability/index.js';

export type LlmMode = 'live' | 'mock';

export function llmMode(): LlmMode {
  if (process.env.PV_LLM_MODE === 'mock') return 'mock';
  if (process.env.PV_LLM_MODE === 'live') return 'live';
  return process.env.ANTHROPIC_API_KEY ? 'live' : 'mock';
}

let client: Anthropic | undefined;
function anthropic(): Anthropic {
  if (!client) {
    client = heliconeEnabled()
      ? new Anthropic({ baseURL: HELICONE_BASE_URL, defaultHeaders: heliconeAuthHeaders() })
      : new Anthropic();
  }
  return client;
}

/** Per-request Helicone session headers (groups every call for one case together). */
function requestOptions(): { headers: Record<string, string> } | undefined {
  if (!heliconeEnabled()) return undefined;
  const caseId = currentCaseId();
  if (!caseId) return undefined;
  return { headers: heliconeSessionHeaders(caseId, currentAgentName()) };
}

/**
 * Redacted {system, prompt} as a chat-style message array for Langfuse's
 * `input` field. PHI/PII is redacted here (defense in depth, per SECURITY.md)
 * before this leaves the process bound for a non-Claude third party.
 */
function redactedInput(system: string, prompt: string): Array<{ role: string; content: string }> {
  return [
    { role: 'system', content: redactPhi(system) },
    { role: 'user', content: redactPhi(prompt) },
  ];
}

// Claude structured outputs (output_config.format) reject numeric/string/array
// constraints. Strip them from the JSON schema before sending — the full Zod
// schema still validates the returned value client-side (so min/max/etc. are
// still enforced). Supported: type, enum, const, anyOf/allOf, $ref, format,
// additionalProperties, required, properties, items, description.
const UNSUPPORTED_SCHEMA_KEYS = new Set([
  'minimum',
  'maximum',
  'exclusiveMinimum',
  'exclusiveMaximum',
  'multipleOf',
  'minLength',
  'maxLength',
  'pattern',
  'minItems',
  'maxItems',
  'uniqueItems',
  'minProperties',
  'maxProperties',
]);

function stripUnsupported(node: unknown): unknown {
  if (Array.isArray(node)) return node.map(stripUnsupported);
  if (node && typeof node === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(node as Record<string, unknown>)) {
      if (UNSUPPORTED_SCHEMA_KEYS.has(k)) continue;
      out[k] = stripUnsupported(v);
    }
    return out;
  }
  return node;
}

function maxTokensFor(model: ModelId): number {
  if (model.includes('opus')) return MAX_TOKENS.opus;
  if (model.includes('haiku')) return MAX_TOKENS.haiku;
  return MAX_TOKENS.sonnet;
}

export interface JsonCompletionArgs<S extends z.ZodTypeAny> {
  model: ModelId;
  system: string;
  prompt: string;
  schema: S;
  /** Enable adaptive extended thinking (e.g. signal detection). */
  thinking?: boolean;
  /** Deterministic value used in mock mode (and as a typed contract). */
  mock: () => z.infer<S>;
}

export interface Completion<T> {
  value: T;
  modelUsed: string;
}

/** Structured JSON completion validated against a Zod schema. */
export async function completeJson<S extends z.ZodTypeAny>(
  args: JsonCompletionArgs<S>,
): Promise<Completion<z.infer<S>>> {
  const t0 = Date.now();
  if (llmMode() === 'mock') {
    const value = args.schema.parse(args.mock());
    recordGeneration({
      name: 'completeJson',
      model: `mock:${args.model}`,
      stopReason: 'mock',
      latencyMs: Date.now() - t0,
      input: redactedInput(args.system, args.prompt),
      output: redactPhi(JSON.stringify(value)),
    });
    return { value, modelUsed: `mock:${args.model}` };
  }
  const jsonSchema = stripUnsupported(zodToJsonSchema(args.schema, { target: 'openApi3' }));
  // Cast params loosely: output_config / thinking may not be in the pinned SDK types.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const params: any = {
    model: args.model,
    max_tokens: maxTokensFor(args.model),
    system: args.system,
    messages: [{ role: 'user', content: args.prompt }],
    output_config: { format: { type: 'json_schema', schema: jsonSchema } },
  };
  if (args.thinking) params.thinking = { type: 'adaptive' };
  const resp = await anthropic().messages.create(params, requestOptions());
  const textBlock = resp.content.find((b) => b.type === 'text');
  const rawOutput = textBlock && textBlock.type === 'text' ? textBlock.text : '';
  recordGeneration({
    name: 'completeJson',
    model: resp.model,
    promptTokens: resp.usage?.input_tokens,
    completionTokens: resp.usage?.output_tokens,
    cacheReadTokens: resp.usage?.cache_read_input_tokens ?? undefined,
    cacheCreationTokens: resp.usage?.cache_creation_input_tokens ?? undefined,
    stopReason: resp.stop_reason ?? undefined,
    requestId: resp._request_id ?? undefined,
    latencyMs: Date.now() - t0,
    input: redactedInput(args.system, args.prompt),
    output: rawOutput ? redactPhi(rawOutput) : undefined,
  });
  if (resp.stop_reason === 'refusal') {
    throw new Error(`Claude declined to respond (stop_reason=refusal) for model ${args.model}`);
  }
  if (!textBlock || textBlock.type !== 'text') {
    throw new Error(`no text content in LLM response (stop_reason=${resp.stop_reason})`);
  }
  const parsed = JSON.parse(rawOutput);
  return { value: args.schema.parse(parsed), modelUsed: resp.model };
}

export interface TextCompletionArgs {
  model: ModelId;
  system: string;
  prompt: string;
  thinking?: boolean;
  mock: () => string;
}

/** Free-text completion. */
export async function completeText(args: TextCompletionArgs): Promise<Completion<string>> {
  const t0 = Date.now();
  if (llmMode() === 'mock') {
    const value = args.mock();
    recordGeneration({
      name: 'completeText',
      model: `mock:${args.model}`,
      stopReason: 'mock',
      latencyMs: Date.now() - t0,
      input: redactedInput(args.system, args.prompt),
      output: redactPhi(value),
    });
    return { value, modelUsed: `mock:${args.model}` };
  }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const params: any = {
    model: args.model,
    max_tokens: maxTokensFor(args.model),
    system: args.system,
    messages: [{ role: 'user', content: args.prompt }],
  };
  if (args.thinking) params.thinking = { type: 'adaptive' };
  const resp = await anthropic().messages.create(params, requestOptions());
  const textBlock = resp.content.find((b) => b.type === 'text');
  const rawOutput = textBlock && textBlock.type === 'text' ? textBlock.text : '';
  recordGeneration({
    name: 'completeText',
    model: resp.model,
    promptTokens: resp.usage?.input_tokens,
    completionTokens: resp.usage?.output_tokens,
    cacheReadTokens: resp.usage?.cache_read_input_tokens ?? undefined,
    cacheCreationTokens: resp.usage?.cache_creation_input_tokens ?? undefined,
    stopReason: resp.stop_reason ?? undefined,
    requestId: resp._request_id ?? undefined,
    latencyMs: Date.now() - t0,
    input: redactedInput(args.system, args.prompt),
    output: rawOutput ? redactPhi(rawOutput) : undefined,
  });
  if (resp.stop_reason === 'refusal') {
    throw new Error(`Claude declined to respond (stop_reason=refusal) for model ${args.model}`);
  }
  return { value: rawOutput, modelUsed: resp.model };
}
