import Link from "next/link";
import { formatMinor } from "@schoolos/core";
import { connectDb } from "@schoolos/db";
import { ActionForm } from "@/components/admin/action-form";
import { PageHeading } from "@/components/admin/page-heading";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { requirePermission } from "@/server/auth";
import { getCashBook } from "@/server/cash-book";
import { getMessages } from "@/lib/locale";
import { makeT } from "@/lib/t";
import { closeCashDayAction, reopenCashDayAction } from "./actions";

export const dynamic = "force-dynamic";

const METHOD_KEY: Record<string, string> = { CASH: "feeCash", BANK: "feeBank", BKASH: "feeBkash", NAGAD: "feeNagad", OTHER: "feeOther" };
const shift = (day: string, by: number) => new Date(Date.parse(`${day}T00:00:00Z`) + by * 86_400_000).toISOString().slice(0, 10);

export default async function CashBookPage({ searchParams }: { searchParams: Promise<{ date?: string }> }) {
  const actor = await requirePermission("fees:read");
  const t = makeT(await getMessages());
  const { date } = await searchParams;
  await connectDb();
  const book = await getCashBook(actor, typeof date === "string" ? date : undefined);
  if (!book) return <PageHeading title={t("cbTitle")} description="" />;
  const money = (n: number) => formatMinor(n, book.currency);
  return (
    <>
      <PageHeading title={t("cbTitle")} description={t("cbDesc")} />
      <Card className="mb-4">
        <form method="get" className="flex flex-wrap items-end gap-2">
          <label className="grid gap-1 text-sm font-medium">{t("cbDate")}<Input type="date" name="date" defaultValue={book.date} required /></label>
          <Button type="submit">{t("cbShow")}</Button>
          <Link className={buttonVariants({ variant: "secondary" })} href={`?date=${shift(book.date, -1)}`}>{t("cbPrev")}</Link>
          <Link className={buttonVariants({ variant: "secondary" })} href={`?date=${shift(book.date, 1)}`}>{t("cbNext")}</Link>
          <Link className={buttonVariants({ variant: "secondary" })} href="/admin/finance/fees">{t("cbBack")}</Link>
        </form>
      </Card>
      <section className="mb-4 grid grid-cols-1 gap-3 xs:grid-cols-2">
        <div className="grid gap-1 rounded-card border border-line bg-surface p-4 shadow-card"><span className="text-xs font-semibold uppercase tracking-wide text-fg-muted">{t("cbCash")}</span><span className="text-xl font-bold tracking-tight text-ok">{money(book.cashMinor)}</span><span className="text-xs text-fg-muted">{t("cbCashHint")}</span></div>
        <div className="grid gap-1 rounded-card border border-line bg-surface p-4 shadow-card"><span className="text-xs font-semibold uppercase tracking-wide text-fg-muted">{t("cbNet")}</span><span className="text-xl font-bold tracking-tight">{money(book.netMinor)}</span><span className="text-xs text-fg-muted">{book.date}</span></div>
      </section>
      <Card className="mb-4">
        {book.closed ? (
          <>
            <p className="m-0 text-sm font-semibold">{t("cbClosed", { net: money(book.closed.netMinor), cash: money(book.closed.cashMinor) })}</p>
            {book.closed.changed ? <p className="m-0 mt-1 text-sm text-err">{t("cbChanged")}</p> : null}
            {book.canReopen ? (
              <ActionForm action={reopenCashDayAction} submitLabel={t("cbReopen")} confirm={t("cbConfirmReopen")}>
                <input type="hidden" name="date" value={book.date} />
                <Input name="reason" placeholder={t("cbReason")} aria-label={t("cbReason")} required minLength={10} maxLength={200} />
              </ActionForm>
            ) : null}
          </>
        ) : book.canClose && !book.truncated ? (
          <>
            <p className="m-0 mb-2 text-sm text-fg-muted">{t("cbOpenHint")}</p>
            <ActionForm action={closeCashDayAction} submitLabel={t("cbClose")} confirm={t("cbConfirmClose", { date: book.date })}>
              <input type="hidden" name="date" value={book.date} />
            </ActionForm>
          </>
        ) : <p className="m-0 text-sm text-fg-muted">{t("cbNotClosed")}</p>}
      </Card>
      {book.receivers.length ? (
        <Card className="mb-4">
          <CardTitle>{t("cbByReceiver")}</CardTitle>
          <div className="mt-2 overflow-x-auto"><table><thead><tr><th>{t("cbReceiver")}</th><th className="text-end">{t("cbCount")}</th><th className="text-end">{t("cbCashCol")}</th><th className="text-end">{t("cbAmount")}</th></tr></thead><tbody>
            {book.receivers.map((r, i) => (
              <tr key={i}><td>{r.name || t("cbUnknownReceiver")}</td><td className="text-end">{r.count}</td><td className="text-end">{money(r.cashMinor)}</td><td className="text-end">{money(r.netMinor)}</td></tr>
            ))}
          </tbody></table></div>
        </Card>
      ) : null}
      {book.truncated ? <p className="mb-3 text-sm text-warn">{t("cbTrunc")}</p> : null}
      {!book.groups.length ? <Card className="mb-4"><p className="m-0 text-sm text-fg-muted">{t("cbEmpty")}</p></Card> : null}
      {book.groups.map((g) => (
        <Card key={g.method} className="mb-4">
          <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2"><CardTitle>{t(METHOD_KEY[g.method] ?? "feeOther")}</CardTitle><b className="text-sm">{money(g.netMinor)}</b></div>
          <div className="overflow-x-auto"><table><thead><tr><th>{t("cbReceipt")}</th><th>{t("cbStudent")}</th><th>{t("cbInvoice")}</th><th className="text-end">{t("cbAmount")}</th></tr></thead><tbody>
            {g.lines.map((l) => (
              <tr key={l.receipt}>
                <td>{l.receipt}{l.kind === "REVERSAL" ? <span className="block text-xs text-err">{t("cbReversal")}{l.reason ? `: ${l.reason}` : ""}</span> : null}</td>
                <td>{l.student}</td>
                <td>{l.invoice}{l.reference ? <span className="block text-xs text-fg-muted">{l.reference}</span> : null}</td>
                <td className="text-end">{money(l.amountMinor)}</td>
              </tr>
            ))}
          </tbody></table></div>
        </Card>
      ))}
    </>
  );
}
