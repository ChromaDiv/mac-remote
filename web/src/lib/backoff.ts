/**
 * Exponential backoff with "equal jitter": half the delay is fixed, half random.
 * Never zero (avoids hammering), never above `max`, spreads reconnect storms.
 */
export function backoffDelay(attempt: number, base = 300, max = 8000, rand: () => number = Math.random): number {
  const exp = Math.min(max, base * 2 ** Math.max(0, attempt));
  return Math.round(exp / 2 + rand() * (exp / 2));
}
