import { describe, expect, it } from "vitest";
import { presign, storageConfig } from "@/server/storage/s3";
import { sniffType } from "@/server/files";

// AWS documentation example for SigV4 query-string signing (virtual-hosted style, us-east-1).
const aws = { endpoint: "https://s3.amazonaws.com", region: "us-east-1", bucket: "examplebucket", accessKeyId: "AKIAIOSFODNN7EXAMPLE", secretAccessKey: "wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY", pathStyle: false };

describe("s3 presign", () => {
  it("matches the AWS SigV4 documentation example", () => {
    const url = presign(aws, "GET", "test.txt", { expires: 86400, now: new Date("2013-05-24T00:00:00Z") });
    expect(url).toContain("https://examplebucket.s3.amazonaws.com/test.txt?");
    expect(url).toContain("X-Amz-Signature=aeeed9bbccd4d02ee5c0109b86d86835f995330da4c265957d157751f604d404");
  });
  it("path style puts the bucket in the path and signs extra query values", () => {
    const url = presign({ ...aws, endpoint: "https://acct.r2.cloudflarestorage.com", pathStyle: true }, "GET", "a b/c.pdf", { query: { "response-content-disposition": 'attachment; filename="x.pdf"' }, now: new Date("2026-12-08T00:00:00Z") });
    expect(url).toMatch(/^https:\/\/acct\.r2\.cloudflarestorage\.com\/examplebucket\/a%20b\/c\.pdf\?/);
    expect(url).toContain("response-content-disposition=attachment%3B%20filename%3D%22x.pdf%22");
    expect(url).toMatch(/X-Amz-Signature=[0-9a-f]{64}$/);
  });
  it("config needs all four values", () => {
    expect(storageConfig({})).toBeNull();
    expect(storageConfig({ STORAGE_ENDPOINT: "https://x", STORAGE_BUCKET: "b", STORAGE_ACCESS_KEY_ID: "k", STORAGE_SECRET_ACCESS_KEY: "s" })).toMatchObject({ region: "auto", pathStyle: true });
  });
});

describe("sniffType", () => {
  it("reads the bytes, not the name", () => {
    expect(sniffType(new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31]))).toBe("application/pdf");
    expect(sniffType(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0]))).toBe("image/png");
    expect(sniffType(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe("image/jpeg");
    expect(sniffType(new TextEncoder().encode("<svg onload=alert(1)>"))).toBeNull();
    expect(sniffType(new Uint8Array([]))).toBeNull();
  });
});
