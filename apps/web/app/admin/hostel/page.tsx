import { ComingSoon } from "@/components/admin/coming-soon";
import { getMessages } from "@/lib/locale";
import { makeT } from "@/lib/t";

export default async function Page() {
  const t = makeT(await getMessages());
  return <ComingSoon title={t("hosTitle")} description={t("hosDesc")} summary={t("hosSummary")} />;
}
