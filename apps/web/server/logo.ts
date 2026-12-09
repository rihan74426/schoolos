import "server-only";
import { createHash } from "node:crypto";
import { inspectLogo, placementFromParam } from "@schoolos/core";
import { AuditEvent, InstitutionLogo, withOptionalTransaction } from "@schoolos/db";
import type { ClientSession } from "mongoose";
import type { Actor } from "./auth";
import { getInstitutionPolicy } from "./policy";
import type { PdfLogo } from "./pdf/kit";

type Placement = PdfLogo["placement"];

type Fail = { ok: false; error: string };
type Meta = { sha256: string; contentType: string; width: number; height: number; size: number; updatedAt?: Date };

/** Logo details without the bytes (for settings). */
export async function logoStatus(institutionId: unknown): Promise<Meta | null> {
  return (await InstitutionLogo.findOne({ institutionId }, "sha256 contentType width height size updatedAt").lean()) as unknown as Meta | null;
}

/** The stored image, for the serving route and for PDFs. */
export async function getLogo(institutionId: unknown): Promise<(Meta & { bytes: Buffer }) | null> {
  const doc = (await InstitutionLogo.findOne({ institutionId }).select("+bytes").lean()) as unknown as (Meta & { bytes: { buffer?: ArrayBufferLike } | Buffer }) | null;
  if (!doc) return null;
  // lean() returns a BSON Binary (bytes in `.buffer`, valid length in `.position`), which Buffer.from would read as empty.
  const raw = doc.bytes as unknown as { buffer?: Uint8Array; position?: number } | Uint8Array;
  const view = !(raw instanceof Uint8Array) && raw.buffer ? raw.buffer.subarray(0, raw.position ?? raw.buffer.length) : (raw as Uint8Array);
  return { ...doc, bytes: Buffer.from(view) };
}

/** Validates by content (never the declared type or file name), replaces the logo, audits hash only. */
export async function saveLogo(actor: Actor, input: ArrayLike<number>): Promise<Fail | { ok: true; sha256: string }> {
  const bytes = Buffer.from(input as unknown as Uint8Array);
  const info = inspectLogo(bytes) as { ok: false; error: string } | { ok: true; contentType: string; width: number; height: number };
  if (!info.ok) return { ok: false, error: info.error };
  const sha256 = createHash("sha256").update(new Uint8Array(bytes)).digest("hex");
  const { institutionId } = actor;
  await withOptionalTransaction(async (txn: ClientSession | null) => {
    const opts = txn ? { session: txn } : {};
    const before = (await InstitutionLogo.findOneAndUpdate(
      { institutionId },
      { $set: { contentType: info.contentType, bytes, sha256, width: info.width, height: info.height, size: bytes.length, updatedByMembershipId: actor.membershipId } },
      { upsert: true, new: false, ...opts },
    ).select("sha256").lean()) as unknown as { sha256: string } | null;
    await AuditEvent.create([{ institutionId, actorMembershipId: actor.membershipId, action: "LOGO_SET", entityType: "InstitutionLogo", entityId: String(institutionId), metadata: { before: before?.sha256 ?? null, after: sha256, size: bytes.length, width: info.width, height: info.height } }], opts);
  });
  return { ok: true, sha256 };
}

export async function removeLogo(actor: Actor): Promise<Fail | { ok: true }> {
  const { institutionId } = actor;
  return withOptionalTransaction(async (txn: ClientSession | null) => {
    const opts = txn ? { session: txn } : {};
    const gone = (await InstitutionLogo.findOneAndDelete({ institutionId }, opts).select("sha256").lean()) as unknown as { sha256: string } | null;
    if (!gone) return { ok: false as const, error: "No logo to remove" };
    await AuditEvent.create([{ institutionId, actorMembershipId: actor.membershipId, action: "LOGO_REMOVED", entityType: "InstitutionLogo", entityId: String(institutionId), metadata: { before: gone.sha256 } }], opts);
    return { ok: true as const };
  });
}

/** School default for printed documents. */
export async function logoPlacementDefault(institutionId: unknown): Promise<Placement> {
  const p = (await getInstitutionPolicy(institutionId))?.policy as { branding?: { logoPlacement?: string } } | undefined;
  return (placementFromParam(p?.branding?.logoPlacement) as Placement | undefined) ?? "TOP";
}

/**
 * Logo for one printed document. `override` is the ?logo= value from the print request (top, watermark, both, none);
 * anything else uses the school default. Returns undefined when there is no logo or placement is NONE.
 * Every document generator calls this and passes the result to newPdf (see CLAUDE.md, Branding).
 */
export async function resolveLogo(institutionId: unknown, override?: string | null): Promise<PdfLogo | undefined> {
  const placement = (placementFromParam(override) as Placement | undefined) ?? (await logoPlacementDefault(institutionId));
  if (placement === "NONE") return undefined;
  const logo = await getLogo(institutionId);
  return logo ? { bytes: logo.bytes, placement } : undefined;
}
