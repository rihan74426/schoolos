import { connectDb } from "@schoolos/db";
import { PageHeading } from "@/components/admin/page-heading";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Notice } from "@/components/ui/notice";
import { getLocale, getMessages } from "@/lib/locale";
import { makeT } from "@/lib/t";
import { resolveActiveMembership } from "@/server/auth";
import { verifyAdmitSerial } from "@/server/exam-documents";

export const dynamic = "force-dynamic";

const TAGS: Record<string, string> = { en: "en-GB", bn: "bn-BD", ar: "ar" };

export default async function VerifyAdmitCardPage(props: { searchParams: Promise<{ serial?: string }> }) {
  const { serial } = await props.searchParams;
  const actor = await resolveActiveMembership();
  const t = makeT(await getMessages());
  const locale = await getLocale();
  await connectDb();
  const when = (iso: string) => new Intl.DateTimeFormat(TAGS[locale] ?? "en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Dhaka" }).format(new Date(iso));
  const res = serial ? await verifyAdmitSerial(actor, serial) : null;
  return (
    <>
      <PageHeading title={t("avTitle")} description={t("avSub")} />
      <Card className="mb-4">
        <form method="get" className="flex flex-wrap items-end gap-2">
          <label className="grid gap-1 text-sm font-medium">{t("avSerial")}
            <Input name="serial" defaultValue={serial ?? ""} placeholder={t("avPlaceholder")} maxLength={20} autoComplete="off" autoCapitalize="characters" />
          </label>
          <Button type="submit">{t("avCheck")}</Button>
        </form>
      </Card>
      {res && "ok" in res ? <Notice tone="error">{t("exmNoAccess")}</Notice> : null}
      {res && "state" in res && res.state === "BAD_FORMAT" ? <Notice tone="error">{t("avBad")}</Notice> : null}
      {res && "state" in res && res.state === "NOT_FOUND" ? <Notice tone="error">{t("avNotFound")}</Notice> : null}
      {res && "state" in res && res.state === "FOUND" ? (
        <Card className="mb-4">
          <p className="m-0 text-base font-semibold">{res.student}{res.studentNumber ? ` · ${res.studentNumber}` : ""}</p>
          <p className="m-0 text-sm">{res.exam}{res.section ? ` · ${res.section}` : ""}</p>
          <p className="m-0 text-sm text-fg-muted">{t("avIssued", { n: res.issueCount, first: when(res.firstIssuedAt), last: when(res.lastIssuedAt) })}</p>
          {res.studentStatus && res.studentStatus !== "ACTIVE" ? <Notice tone="error">{t("avInactive")}</Notice> : null}
        </Card>
      ) : null}
    </>
  );
}
