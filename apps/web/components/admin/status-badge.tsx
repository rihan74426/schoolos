import { Badge } from "@/components/ui/badge";
import { getMessages } from "@/lib/locale";

const TONES: Record<string, "brand" | "ok" | "warn" | "err" | "muted"> = {
  DRAFT: "muted", ENTRY: "brand", SUBMITTED: "warn", APPROVED: "ok", PUBLISHED: "ok",
  PASS: "ok", FAIL: "err",
};

export async function StatusBadge({ status, children }: { status: string; children?: React.ReactNode }) {
  const key = status.toUpperCase();
  const label = (await getMessages())[`st_${key}`] ?? status.toLowerCase();
  return <Badge tone={TONES[key] ?? "brand"}>{children ?? label}</Badge>;
}
