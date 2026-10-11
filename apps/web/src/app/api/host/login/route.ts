import { NextResponse } from "next/server";
import { getApp, hostSessionSecret } from "@/server/app";
import {
  HOST_SESSION_COOKIE,
  HOST_SESSION_TTL_MS,
  accessKeyMatches,
  createHostSessionToken,
  isSameOrigin,
  safeNextPath,
} from "@/server/host-auth";

/** Local demo access: shared key → host-scoped session cookie. Not couple authentication. */
export async function POST(request: Request) {
  const app = getApp();
  const to = (path: string) => NextResponse.redirect(new URL(path, request.url), 303);
  if (!isSameOrigin(request)) return new Response(null, { status: 403 });
  if (!app.config.hostAccessKey) return to("/host/login");

  // Demo-grade limiter. X-Forwarded-For is only trustworthy behind a known proxy.
  const client = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "direct";
  if (!app.loginLimiter.take(client, Date.now())) return to("/host/login?error=limited");

  const form = await request.formData().catch(() => null);
  const provided = form?.get("accessKey");
  const next = safeNextPath(form?.get("next"));
  if (typeof provided !== "string" || !accessKeyMatches(app.config.hostAccessKey, provided)) {
    return to(`/host/login?error=invalid${next !== "/host" ? `&next=${encodeURIComponent(next)}` : ""}`);
  }
  app.loginLimiter.reset(client);

  const hostId = await app.hosts.ensureDemoHost();
  const response = to(next);
  response.cookies.set(HOST_SESSION_COOKIE, createHostSessionToken(hostSessionSecret(app.config), hostId, new Date()), {
    httpOnly: true,
    sameSite: "lax",
    secure: app.config.secureCookies,
    path: "/",
    maxAge: HOST_SESSION_TTL_MS / 1000,
  });
  return response;
}
