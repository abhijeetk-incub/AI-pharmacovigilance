export const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL ?? 'http://localhost:7900';

/** GET with no caching — used by server components for always-fresh reads. */
export async function apiGet<T>(path: string): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, { cache: 'no-store' });
  if (!res.ok) {
    throw new Error(`API ${path} → ${res.status}`);
  }
  return (await res.json()) as T;
}

/** Safe GET returning a fallback on failure (so a down API doesn't crash a page). */
export async function apiGetSafe<T>(path: string, fallback: T): Promise<T> {
  try {
    return await apiGet<T>(path);
  } catch {
    return fallback;
  }
}
