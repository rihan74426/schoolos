import type { Metadata } from "next";
import { connectDb } from "@schoolos/db";
import { ActionForm } from "@/components/admin/action-form";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { getPublicForm } from "@/server/public-admission";
import { applyAction } from "./actions";
import { getMessages } from "@/lib/locale";
import { makeT } from "@/lib/t";

export const dynamic = "force-dynamic";
export async function generateMetadata(): Promise<Metadata> {
  const t = makeT(await getMessages());
  return { title: t("apMeta"), referrer: "no-referrer" };
}

export default async function ApplyPage(props: { params: Promise<{ slug: string }> }) {
  const { slug } = await props.params;
  const t = makeT(await getMessages());
  await connectDb();
  const form = await getPublicForm(slug);
  if (!form) {
    return (
      <main className="grid min-h-dvh place-items-center bg-bg p-4">
        <Card className="mx-auto grid w-full max-w-md gap-3 p-6">
          <h1 className="m-0 text-xl font-bold">{t("apNA")}</h1>
          <p className="m-0 text-sm text-fg-muted">{t("apNABody")}</p>
        </Card>
      </main>
    );
  }
  return (
    <main className="mx-auto grid min-h-dvh max-w-xl content-start gap-4 bg-bg p-4">
      <h1 className="m-0 text-xl font-bold">{t("apTitle", { school: form.schoolName })}</h1>
      <Card>
        <ActionForm action={applyAction.bind(null, slug)} submitLabel={t("apSend")} className="grid gap-3">
          <input type="hidden" name="token" value={form.token} />
          {/* Honeypot: people never see or fill this. */}
          <div aria-hidden="true" className="absolute -start-[9999px] h-0 w-0 overflow-hidden"><label>{t("apWebsite")}<input type="text" name="website" tabIndex={-1} autoComplete="off" /></label></div>
          <p className="m-0 text-sm font-semibold">{t("apChild")}</p>
          <label className="grid gap-1 text-sm font-medium">{t("apFirst")}<Input name="firstName" required maxLength={60} /></label>
          <label className="grid gap-1 text-sm font-medium">{t("apLast")}<Input name="lastName" maxLength={60} /></label>
          <label className="grid gap-1 text-sm font-medium">{t("apDob")}<Input type="date" name="dateOfBirth" /></label>
          <label className="grid gap-1 text-sm font-medium">{t("apClass")}<Select name="gradeLevelId" required defaultValue=""><option value="">{t("schChoose")}</option>{form.classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select></label>
          <p className="m-0 mt-2 text-sm font-semibold">{t("apGuardian")}</p>
          <label className="grid gap-1 text-sm font-medium">{t("wlFullName")}<Input name="guardianName" required maxLength={100} /></label>
          <label className="grid gap-1 text-sm font-medium">{t("apPhone")}<Input name="guardianPhone" type="tel" inputMode="tel" required placeholder="01XXXXXXXXX" /></label>
          <label className="grid gap-1 text-sm font-medium">{t("apRel")}<Input name="relationship" placeholder={t("apRelPh")} maxLength={40} /></label>
          <label className="grid gap-1 text-sm font-medium">{t("apMsg")}<Textarea name="note" rows={3} maxLength={500} /></label>
          <label className="flex items-start gap-2 text-sm"><input type="checkbox" name="consent" required className="mt-1" /> {t("apConsent", { school: form.schoolName })}</label>
        </ActionForm>
      </Card>
    </main>
  );
}
