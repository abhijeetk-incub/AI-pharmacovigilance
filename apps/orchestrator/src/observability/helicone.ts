/**
 * Helicone integration — proxy-based. Point the Anthropic client's baseURL at
 * Helicone instead of api.anthropic.com; every LLM call is then observed
 * automatically with zero per-call instrumentation. Session headers group all
 * calls belonging to one case into a single session in the Helicone dashboard.
 *
 * https://docs.helicone.ai/integrations/anthropic/javascript
 * https://docs.helicone.ai/features/sessions
 */
import { env } from '@pv/shared';

export const HELICONE_BASE_URL = 'https://anthropic.helicone.ai';

export function heliconeEnabled(): boolean {
  const driver = env.OBSERVABILITY_DRIVER;
  return (driver === 'helicone' || driver === 'both') && !!env.HELICONE_API_KEY;
}

export function heliconeAuthHeaders(): Record<string, string> {
  return { 'Helicone-Auth': `Bearer ${env.HELICONE_API_KEY}` };
}

/** Group every LLM call for one case into a single Helicone session. */
export function heliconeSessionHeaders(
  caseId: string,
  agentName?: string,
): Record<string, string> {
  const headers: Record<string, string> = {
    'Helicone-Session-Id': caseId,
    'Helicone-Session-Name': 'PV case pipeline',
  };
  if (agentName) headers['Helicone-Session-Path'] = `/${agentName}`;
  return headers;
}
