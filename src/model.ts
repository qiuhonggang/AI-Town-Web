import type { ModelContext, ModelDecision } from './contracts';
import type { WildlifeContext, WildlifeDecision } from './wildlife';

type ModelStatus = { enabled: boolean };

export async function getModelStatus(signal?: AbortSignal): Promise<ModelStatus> {
  try {
    const response = await fetch('/api/model/status', {
      signal: signal ?? AbortSignal.timeout(3_000),
      headers: { Accept: 'application/json' },
      cache: 'no-store',
    });
    if (!response.ok || !response.headers.get('content-type')?.includes('application/json')) {
      return { enabled: false };
    }
    const data = await response.json();
    return { enabled: data?.enabled === true };
  } catch {
    return { enabled: false };
  }
}

export async function requestModelDecision(
  context: ModelContext,
  signal?: AbortSignal,
): Promise<ModelDecision | null> {
  try {
    const timeout = AbortSignal.timeout(39_000);
    const response = await fetch('/api/model/decision', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      body: JSON.stringify(context),
    });
    if (!response.ok) return null;
    const decision = await response.json() as Partial<ModelDecision> | null;
    if (!decision?.action || !context.actions.includes(decision.action)
      || typeof decision.reason !== 'string' || !decision.reason.trim()) return null;
    const speech = typeof decision.speech === 'string' ? decision.speech.trim().slice(0, 32) : '';
    return {
      action: decision.action,
      reason: decision.reason.trim().slice(0, 72),
      ...(speech ? { speech } : {}),
    };
  } catch {
    return null;
  }
}

export async function requestWildlifeDecision(context: WildlifeContext, signal: AbortSignal): Promise<WildlifeDecision | null> {
  try {
    const response = await fetch('/api/model/wildlife', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(context),
      signal,
    });
    if (!response.ok) return null;
    const result = await response.json() as Partial<WildlifeDecision> | null;
    if (!result?.action || !context.options.some(option => option.action === result.action)
      || typeof result.reason !== 'string' || !result.reason.trim()) return null;
    return { action: result.action, reason: result.reason.trim().slice(0, 72) };
  } catch {
    return null;
  }
}
