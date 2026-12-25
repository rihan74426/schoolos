import { ComingSoon } from "@/components/admin/coming-soon";
import { getMessages } from "@/lib/locale";
import { makeT } from "@/lib/t";

export default async function Page() {
  const t = makeT(await getMessages());
  return <ComingSoon title={t("csTitle")} description={t("csDesc")} summary={t("csSummary")} />;
}
