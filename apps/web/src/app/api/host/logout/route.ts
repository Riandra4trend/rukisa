import { NextResponse } from "next/server";
import { HOST_SESSION_COOKIE, isSameOrigin } from "@/server/host-auth";

export async function POST(request: Request) {
  if (!isSameOrigin(request)) return new Response(null, { status: 403 });
  const response = NextResponse.redirect(new URL("/host/login", request.url), 303);
  response.cookies.delete(HOST_SESSION_COOKIE);
  return response;
}
