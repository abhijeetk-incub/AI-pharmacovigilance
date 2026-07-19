/**
 * Central model-ID mapping. Import from here — never hardcode a model string
 * in an agent. Model IDs change; this is the one place to update them.
 *
 * Tier rationale:
 *   - Opus  (claude-opus-4-8): safety-critical judgment (seriousness, signal
 *     detection, regulatory drafting) and the lead orchestrator.
 *   - Sonnet(claude-sonnet-5): structured extraction / tool-use (intake, coding).
 *   - Haiku (claude-haiku-4-5): cheap, fast classification & short generation
 *     (validation, duplicate reasoning, notifications).
 */
export const MODELS = {
  opus: 'claude-opus-4-8',
  sonnet: 'claude-sonnet-5',
  haiku: 'claude-haiku-4-5',
} as const;

export type ModelTier = keyof typeof MODELS;
export type ModelId = (typeof MODELS)[ModelTier];

/** Per-agent model assignment (mirrors CLAUDE.md §2). */
export const AGENT_MODELS = {
  orchestrator: MODELS.opus,
  intake: MODELS.sonnet,
  validation: MODELS.haiku,
  'medical-coding': MODELS.sonnet,
  'duplicate-detection': MODELS.haiku,
  seriousness: MODELS.opus,
  'signal-detection': MODELS.opus,
  'regulatory-reporting': MODELS.opus,
  notification: MODELS.haiku,
} as const;

export type AgentName = keyof typeof AGENT_MODELS;

/** Default max_tokens per tier (streaming used for the large ones). */
export const MAX_TOKENS = {
  opus: 16000,
  sonnet: 16000,
  haiku: 4096,
} as const;
