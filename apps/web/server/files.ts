import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { isObjectIdOrHexString } from "mongoose";
import type { ClientSession } from "mongoose";
import { can } from "@schoolos/core";
import { AuditEvent, StoredFile, withOptionalTransaction } from "@schoolos/db";
import type { Actor } from "./auth";
import { deleteObject, downloadUrl, putObject, storageConfig } from "./storage/s3";

export const MAX_FILE_BYTES = 5 * 1024 * 1024;
const PURPOSES = ["ADMISSION_DOC", "STUDENT_PHOTO", "GENERAL"] as const;
type Fail = { ok: false; error: string };
type Row = { _id: unknown; key: string; originalName: string; contentType: string; status: string };

/** Content type from the bytes, never from the client. PDF, PNG and JPEG only. */
const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
export function sniffType(b: Uint8Array): "application/pdf" | "image/png" | "image/jpeg" | null {
  if (b.length > 4 && [0x25, 0x50, 0x44, 0x46, 0x2d].every((v, i) => b[i] === v)) return "application/pdf";
  if (b.length > 8 && PNG.every((v, i) => b[i] === v)) return "image/png";
  if (b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  return null;
}

export async function uploadFile(actor: Actor, input: { purpose: string; entityType?: string; entityId?: string; name: string; bytes: Uint8Array }): Promise<Fail | { ok: true; id: string }> {
  if (!can(actor.role, "files:write")) return { ok: false, error: "Not allowed" };
  const cfg = storageConfig();
  if (!cfg) return { ok: false, error: "File storage is not configured" };
  const purpose = PURPOSES.find((p) => p === input.purpose);
  if (!purpose) return { ok: false, error: "Unknown file purpose" };
  if (input.bytes.length < 1 || input.bytes.length > MAX_FILE_BYTES) return { ok: false, error: "File must be between 1 byte and 5 MB" };
  const contentType = sniffType(input.bytes);
  if (!contentType) return { ok: false, error: "Only PDF, PNG or JPEG files are allowed" };
  if (input.entityId && !isObjectIdOrHexString(input.entityId)) return { ok: false, error: "Bad record id" };

  const { institutionId } = actor;
  const key = `${String(institutionId)}/${randomBytes(18).toString("hex")}`;
  const name = input.name.replace(/[\\/\0-\x1f]/g, "_").trim().slice(0, 200) || "file";
  // Row first, bytes second: a failed upload leaves a row we delete, never an orphaned object nobody can find.
  const created = await withOptionalTransaction(async (txn: ClientSession | null) => {
    const [row] = await StoredFile.create([{ institutionId, key, purpose, entityType: input.entityType, entityId: input.entityId, originalName: name, contentType, sizeBytes: input.bytes.length, sha256: createHash("sha256").update(input.bytes).digest("hex"), uploadedByMembershipId: actor.membershipId }], txn ? { session: txn } : {});
    await AuditEvent.create([{ institutionId, actorMembershipId: actor.membershipId, action: "FILE_UPLOADED", entityType: "StoredFile", entityId: String(row._id), metadata: { purpose, contentType, sizeBytes: input.bytes.length } }], txn ? { session: txn } : {});
    return String(row._id);
  });
  try {
    await putObject(cfg, key, input.bytes, contentType);
  } catch {
    await StoredFile.deleteOne({ _id: created, institutionId });
    return { ok: false, error: "Upload failed, try again" };
  }
  return { ok: true, id: created };
}

/** A 60-second download link for one file of the actor's school. Audited: these are children's documents. */
export async function fileDownload(actor: Actor, fileId: string): Promise<Fail | { ok: true; url: string }> {
  if (!can(actor.role, "files:read") || !isObjectIdOrHexString(fileId)) return { ok: false, error: "File not found" };
  const cfg = storageConfig();
  if (!cfg) return { ok: false, error: "File storage is not configured" };
  const row = (await StoredFile.findOne({ _id: fileId, institutionId: actor.institutionId, status: "ACTIVE" }).lean()) as unknown as Row | null;
  if (!row) return { ok: false, error: "File not found" };
  await AuditEvent.create({ institutionId: actor.institutionId, actorMembershipId: actor.membershipId, action: "FILE_DOWNLOADED", entityType: "StoredFile", entityId: String(row._id), metadata: {} });
  return { ok: true, url: downloadUrl(cfg, row.key, row.originalName, row.contentType) };
}

export async function deleteFile(actor: Actor, fileId: string): Promise<Fail | { ok: true }> {
  if (!can(actor.role, "files:write") || !isObjectIdOrHexString(fileId)) return { ok: false, error: "File not found" };
  const cfg = storageConfig();
  if (!cfg) return { ok: false, error: "File storage is not configured" };
  const { institutionId } = actor;
  const claimed = (await withOptionalTransaction(async (txn: ClientSession | null) => {
    const row = await StoredFile.findOneAndUpdate({ _id: fileId, institutionId, status: "ACTIVE" }, { $set: { status: "DELETED", deletedAt: new Date() } }, { new: true, ...(txn ? { session: txn } : {}) }).lean();
    if (!row) return null;
    await AuditEvent.create([{ institutionId, actorMembershipId: actor.membershipId, action: "FILE_DELETED", entityType: "StoredFile", entityId: fileId, metadata: {} }], txn ? { session: txn } : {});
    return row as unknown as Row;
  })) as Row | null;
  if (!claimed) return { ok: false, error: "File not found" };
  try { await deleteObject(cfg, claimed.key); } catch { /* row is already DELETED; the object is unreachable and a sweep can remove it */ }
  return { ok: true };
}
