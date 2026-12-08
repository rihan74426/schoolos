import { createHash, createHmac } from "node:crypto";

/**
 * Minimal S3-compatible client (AWS S3, Cloudflare R2, Backblaze B2, MinIO) using SigV4 query signing.
 * No SDK: three operations over presigned URLs. Credentials come from env and never leave the server.
 */
export type S3Config = { endpoint: string; region: string; bucket: string; accessKeyId: string; secretAccessKey: string; pathStyle: boolean };

type Bin = string | Uint8Array;
const hex = (b: Bin) => createHash("sha256").update(b).digest("hex");
const hmac = (k: Bin, d: string) => createHmac("sha256", k).update(d).digest() as unknown as Uint8Array;
const enc = (s: string) => encodeURIComponent(s).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);

export function storageConfig(env: Record<string, string | undefined> = process.env): S3Config | null {
  const { STORAGE_ENDPOINT: endpoint, STORAGE_REGION: region, STORAGE_BUCKET: bucket, STORAGE_ACCESS_KEY_ID: accessKeyId, STORAGE_SECRET_ACCESS_KEY: secretAccessKey } = env;
  if (!endpoint || !bucket || !accessKeyId || !secretAccessKey) return null;
  return { endpoint, region: region || "auto", bucket, accessKeyId, secretAccessKey, pathStyle: env.STORAGE_PATH_STYLE !== "false" };
}

/** Presigned URL for one object. `now` is injectable for tests. */
export function presign(cfg: S3Config, method: "GET" | "PUT" | "DELETE", key: string, opts: { expires?: number; query?: Record<string, string>; now?: Date } = {}): string {
  const u = new URL(cfg.endpoint);
  const host = cfg.pathStyle ? u.host : `${cfg.bucket}.${u.host}`;
  const path = (cfg.pathStyle ? `/${cfg.bucket}/${key}` : `/${key}`).split("/").map(enc).join("/");
  const stamp = (opts.now ?? new Date()).toISOString().replace(/[:-]|\.\d{3}/g, ""); // 20130524T000000Z
  const date = stamp.slice(0, 8);
  const scope = `${date}/${cfg.region}/s3/aws4_request`;
  const params: Record<string, string> = {
    ...opts.query,
    "X-Amz-Algorithm": "AWS4-HMAC-SHA256",
    "X-Amz-Credential": `${cfg.accessKeyId}/${scope}`,
    "X-Amz-Date": stamp,
    "X-Amz-Expires": String(opts.expires ?? 60),
    "X-Amz-SignedHeaders": "host",
  };
  const query = Object.keys(params).sort().map((k) => `${enc(k)}=${enc(params[k])}`).join("&");
  const canonical = [method, path, query, `host:${host}\n`, "host", "UNSIGNED-PAYLOAD"].join("\n");
  const toSign = ["AWS4-HMAC-SHA256", stamp, scope, hex(canonical)].join("\n");
  const kSigning = hmac(hmac(hmac(hmac(`AWS4${cfg.secretAccessKey}`, date), cfg.region), "s3"), "aws4_request");
  const signature = createHmac("sha256", kSigning as Bin).update(toSign).digest("hex");
  return `${u.protocol}//${host}${path}?${query}&X-Amz-Signature=${signature}`;
}

export async function putObject(cfg: S3Config, key: string, body: Uint8Array, contentType: string): Promise<void> {
  const res = await fetch(presign(cfg, "PUT", key), { method: "PUT", body: body as unknown as BodyInit, headers: { "Content-Type": contentType } });
  if (!res.ok) throw new Error(`Storage upload failed (${res.status})`);
}

export async function deleteObject(cfg: S3Config, key: string): Promise<void> {
  const res = await fetch(presign(cfg, "DELETE", key), { method: "DELETE" });
  if (!res.ok && res.status !== 404) throw new Error(`Storage delete failed (${res.status})`);
}

/** Short-lived download link. `filename` becomes the download name; the bucket itself stays private. */
export function downloadUrl(cfg: S3Config, key: string, filename: string, contentType: string): string {
  const safe = filename.replace(/[^\w.\- ]+/g, "_").slice(0, 120) || "file";
  return presign(cfg, "GET", key, { expires: 60, query: { "response-content-disposition": `attachment; filename="${safe}"`, "response-content-type": contentType } });
}
