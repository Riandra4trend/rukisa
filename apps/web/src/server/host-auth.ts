import { createHash, timingSafeEqual } from "node:crypto";
import { sign, verifySignature } from "./signing.ts";

/**
 * LOCAL DEMO host access: one shared access key (RUKISA_HOST_ACCESS_KEY) exchanged
 * for a signed, HttpOnly session cookie naming the demo host. Every query is then
 * scoped to that host. This is not couple authentication: real accounts (email
 * login, co-hosts, recovery) are a later milestone.
 */

export const HOST_SESSION_COOKIE = "rukisa_host";
export const HOST_SESSION_TTL_MS = 12 * 60 * 60_000;

export type HostSession = { hostId: string; expiresAt: number };

// Domain separation: the same secret also signs upload URLs.
const SESSION_CONTEXT = "host-session.";

export function createHostSessionToken(
  secret: string,
  hostId: string,
  now: Date,
  ttlMs: number = HOST_SESSION_TTL_MS,
): string {
  const payload = Buffer.from(JSON.stringify({ v: 2, h: hostId, x: now.getTime() + ttlMs })).toString("base64url");
  return `${payload}.${sign(secret, SESSION_CONTEXT + payload)}`;
}

export function readHostSession(secret: string, token: string | undefined, now: Date): HostSession | null {
  if (!token) return null;
  const [payload, signature, ...rest] = token.split(".");
  if (!payload || !signature || rest.length > 0) return null;
  if (!verifySignature(secret, SESSION_CONTEXT + payload, signature)) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as Record<string, unknown>;
    if (data.v !== 2 || typeof data.h !== "string" || typeof data.x !== "number") return null;
    if (data.x <= now.getTime()) return null;
    return { hostId: data.h, expiresAt: data.x };
  } catch {
    return null;
  }
}

export function accessKeyMatches(expected: string, provided: string): boolean {
  // Hash both sides so the comparison is constant-time regardless of length.
  const a = createHash("sha256").update(expected).digest();
  const b = createHash("sha256").update(provided).digest();
  return timingSafeEqual(a, b);
}

/** Same-origin check for cookie-authenticated form posts (CSRF defence for route handlers). */
export function isSameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return true; // Non-browser clients and some same-origin navigations omit it.
  try {
    return new URL(origin).host === (request.headers.get("x-forwarded-host") ?? request.headers.get("host"));
  } catch {
    return false;
  }
}

/** Only same-site dashboard paths may be used as a post-login destination. */
export function safeNextPath(value: unknown): string {
  return typeof value === "string" && /^\/host(\/[A-Za-z0-9/_-]*)?$/.test(value) ? value : "/host";
}

/** In-memory fixed-window limiter (single process, demo-grade). */
export function createAttemptLimiter(options: { max: number; windowMs: number }) {
  const attempts = new Map<string, { count: number; resetAt: number }>();
  return {
    /** Records an attempt; false when the key is over the limit for the current window. */
    take(key: string, now: number): boolean {
      if (attempts.size > 1000) {
        for (const [k, entry] of attempts) if (entry.resetAt <= now) attempts.delete(k);
      }
      const entry = attempts.get(key);
      if (!entry || entry.resetAt <= now) {
        attempts.set(key, { count: 1, resetAt: now + options.windowMs });
        return true;
      }
      entry.count += 1;
      return entry.count <= options.max;
    },
    reset(key: string): void {
      attempts.delete(key);
    },
  };
}
