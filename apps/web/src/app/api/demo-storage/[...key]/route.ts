import { getApp } from "@/server/app";
import { json } from "@/server/http";

/**
 * DEMO stand-in for a presigned S3 PUT target. Accepts only requests carrying a
 * valid, unexpired signature for this exact key, size and content type.
 */
export async function PUT(request: Request, { params }: { params: Promise<{ key: string[] }> }) {
  const { key } = await params;
  const result = await getApp().storage.receiveUpload({
    key: key.join("/"),
    params: new URL(request.url).searchParams,
    contentType: request.headers.get("content-type"),
    contentLength: request.headers.get("content-length"),
    body: request.body,
    now: new Date(),
  });
  return result.ok ? new Response(null, { status: 200 }) : json({ error: result.error }, result.status);
}
