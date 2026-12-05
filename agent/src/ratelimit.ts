// Token bucket for per-connection message rates, plus a global auth-failure lockout.
// (tailscale serve proxies every client from 127.0.0.1, so per-IP limits are meaningless.)

export class TokenBucket {
  private tokens: number;
  private last: number;

  constructor(private readonly ratePerSec: number, private readonly burst: number, private readonly now: () => number = Date.now) {
    this.tokens = burst;
    this.last = now();
  }

  take(n = 1): boolean {
    const t = this.now();
    this.tokens = Math.min(this.burst, this.tokens + ((t - this.last) / 1000) * this.ratePerSec);
    this.last = t;
    if (this.tokens < n) return false;
    this.tokens -= n;
    return true;
  }
}

export class AuthGuard {
  private failures: number[] = [];
  private lockedUntil = 0;

  constructor(
    private readonly maxFailures = 8,
    private readonly windowMs = 60_000,
    private readonly lockMs = 60_000,
    private readonly now: () => number = Date.now,
  ) {}

  locked(): boolean {
    return this.now() < this.lockedUntil;
  }

  fail(): void {
    const t = this.now();
    this.failures = this.failures.filter((f) => t - f < this.windowMs);
    this.failures.push(t);
    if (this.failures.length >= this.maxFailures) {
      this.lockedUntil = t + this.lockMs;
      this.failures = [];
    }
  }

  succeed(): void {
    this.failures = [];
  }
}
