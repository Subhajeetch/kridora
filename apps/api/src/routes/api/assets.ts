import { Hono } from "hono";
import { ApiError } from "../../lib/errors";
import { isValidAssetKey } from "../../lib/r2";
import type { AppContext } from "../../types";

export const assetsRoutes = new Hono<AppContext>();

function normalizeEtag(etag: string): string {
  return etag.replace(/^W\//i, "").replace(/^"|"$/g, "");
}

assetsRoutes.get("/assets/*", async (c) => {
  const bucket = c.env.ASSETS_BUCKET;
  if (!bucket) {
    throw new ApiError("NOT_FOUND", "Asset storage is not available.");
  }

  const rawPath = c.req.path.slice("/assets/".length);
  let key: string;
  try {
    key = decodeURIComponent(rawPath);
  } catch {
    throw new ApiError("VALIDATION_ERROR", "Malformed asset path.");
  }

  if (!isValidAssetKey(key)) {
    throw new ApiError("NOT_FOUND", "Asset not found.");
  }

  const object = await bucket.get(key);
  if (!object) {
    throw new ApiError("NOT_FOUND", "Asset not found.");
  }

  const headers = new Headers();
  object.writeHttpMetadata(headers);
  if (!headers.has("Content-Type")) {
    headers.set("Content-Type", "application/octet-stream");
  }
  headers.set("ETag", object.httpEtag);
  headers.set(
    "Cache-Control",
    headers.get("Cache-Control") || "public, max-age=31536000, immutable",
  );
  headers.set("Cross-Origin-Resource-Policy", "cross-origin");
  headers.set("Access-Control-Allow-Origin", "*");
  headers.set("Access-Control-Allow-Methods", "GET, HEAD, OPTIONS");
  headers.set("X-Content-Type-Options", "nosniff");

  const ifNoneMatch = c.req.header("If-None-Match");
  if (
    ifNoneMatch &&
    normalizeEtag(ifNoneMatch) === normalizeEtag(object.httpEtag)
  ) {
    return new Response(null, { status: 304, headers });
  }

  return new Response(object.body, { status: 200, headers });
});
