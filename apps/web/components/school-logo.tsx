import { logoStatus } from "@/server/logo";
import { resolveActiveMembership } from "@/server/auth";

/**
 * The signed-in school's logo, or `fallback` when none is set. Served by /api/logo (members of that school only).
 * The hash in the query string makes the browser refetch only when the logo changes.
 */
export async function SchoolLogo({ institutionId, className, fallback }: { institutionId?: unknown; className?: string; fallback?: React.ReactNode }) {
  let id = institutionId;
  if (id === undefined) {
    try {
      id = (await resolveActiveMembership()).institutionId;
    } catch {
      return <>{fallback}</>;
    }
  }
  const logo = id ? await logoStatus(id) : null;
  if (!logo) return <>{fallback}</>;
  // eslint-disable-next-line @next/next/no-img-element -- private, hashed URL; next/image would add a public optimizer URL
  return <img src={`/api/logo?v=${logo.sha256.slice(0, 12)}`} alt="" width={36} height={36} className={className} />;
}
