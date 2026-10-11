import assert from "node:assert/strict";
import { test } from "node:test";
import {
  accessKeyMatches,
  createAttemptLimiter,
  createHostSessionToken,
  isSameOrigin,
  readHostSession,
  safeNextPath,
} from "./host-auth.ts";

const secret = "k".repeat(32);
const now = new Date("2026-11-14T03:00:00Z");
const HOST = "6f1c1e8a-5d7e-4a43-9a51-2f5c3d8e9a10";

test("host session tokens round-trip and name the host", () => {
  const token = createHostSessionToken(secret, HOST, now);
  assert.equal(readHostSession(secret, token, now)?.hostId, HOST);
});

test("tampered, foreign, expired, old-format and missing sessions are rejected", () => {
  const token = createHostSessionToken(secret, HOST, now, 60_000);
  const [payload, signature] = token.split(".");
  const forged = Buffer.from(JSON.stringify({ v: 2, h: "someone-else", x: now.getTime() + 60_000 })).toString("base64url");
  const v1 = Buffer.from(JSON.stringify({ v: 1, e: "demo", x: now.getTime() + 60_000 })).toString("base64url");

  assert.equal(readHostSession(secret, `${forged}.${signature}`, now), null);
  assert.equal(readHostSession(secret, `${payload}.${signature}x`, now), null);
  assert.equal(readHostSession("z".repeat(32), token, now), null);
  assert.equal(readHostSession(secret, token, new Date(now.getTime() + 60_000)), null);
  assert.equal(readHostSession(secret, `${v1}.${signature}`, now), null);
  assert.equal(readHostSession(secret, undefined, now), null);
  assert.equal(readHostSession(secret, "garbage", now), null);
});

test("access key comparison", () => {
  assert.equal(accessKeyMatches("correct horse battery", "correct horse battery"), true);
  assert.equal(accessKeyMatches("correct horse battery", "correct horse"), false);
  assert.equal(accessKeyMatches("correct horse battery", ""), false);
});

test("login attempts are limited per key and window", () => {
  const limiter = createAttemptLimiter({ max: 2, windowMs: 1000 });
  assert.equal(limiter.take("ip", 0), true);
  assert.equal(limiter.take("ip", 1), true);
  assert.equal(limiter.take("ip", 2), false);
  assert.equal(limiter.take("other", 2), true);
  assert.equal(limiter.take("ip", 1001), true);
});

test("cross-origin form posts and open redirects are refused", () => {
  const post = (origin?: string) =>
    new Request("http://localhost:3000/api/host/login", {
      method: "POST",
      headers: { host: "localhost:3000", ...(origin ? { origin } : {}) },
    });
  assert.equal(isSameOrigin(post("http://localhost:3000")), true);
  assert.equal(isSameOrigin(post()), true);
  assert.equal(isSameOrigin(post("https://evil.example")), false);

  assert.equal(safeNextPath("/host/events/abc"), "/host/events/abc");
  assert.equal(safeNextPath("//evil.example"), "/host");
  assert.equal(safeNextPath("https://evil.example/host"), "/host");
  assert.equal(safeNextPath("/hosting"), "/host");
  assert.equal(safeNextPath(undefined), "/host");
});
