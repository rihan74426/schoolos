"use client";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Notice } from "@/components/ui/notice";
import { makeClientT, type Labels } from "@/lib/client-t";

type Row = { name: string; className: string; roll: string; section: string; date: string };
const KEYS = ["admitAddress", "admitPhone", "admitTerm"] as const;
const keep = (k: string, v?: string) => { try { if (v === undefined) return localStorage.getItem(k) ?? ""; localStorage.setItem(k, v); } catch { /* storage can be blocked */ } return ""; };

/** Upload a list, look at what was read, then download the cards. Nothing is saved on the server. */
export function AdmitListForm({ examId, labels }: { examId: string; labels: Labels }) {
  const t = makeClientT(labels);
  const [file, setFile] = useState<File | null>(null);
  const [address, setAddress] = useState("");
  const [phone, setPhone] = useState("");
  const [term, setTerm] = useState("");
  const [rows, setRows] = useState<Row[] | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  // Browser-only storage cannot be read during server rendering, so the remembered lines load after mount.
  // eslint-disable-next-line react-hooks/set-state-in-effect -- one-time hydration from localStorage
  useEffect(() => { setAddress(keep(KEYS[0])); setPhone(keep(KEYS[1])); setTerm(keep(KEYS[2])); }, []);

  const send = async (preview: boolean) => {
    if (!file) { setError(t("admChooseFile")); return; }
    setBusy(true); setError("");
    try {
      keep(KEYS[0], address); keep(KEYS[1], phone); keep(KEYS[2], term);
      const body = new FormData();
      body.set("file", file); body.set("address", address); body.set("phone", phone); body.set("termLine", term);
      const res = await fetch(`/admin/exams/${examId}/admit-list/pdf${preview ? "?preview=1" : ""}`, { method: "POST", body });
      if (!res.ok) { setError(((await res.json().catch(() => null)) as { error?: string } | null)?.error ?? t("admWentWrong")); return; }
      if (preview) { const j = (await res.json()) as { rows: Row[]; warnings: string[] }; setRows(j.rows); setWarnings(j.warnings); return; }
      const url = URL.createObjectURL(await res.blob());
      const a = document.createElement("a");
      a.href = url; a.download = "admit-cards.pdf"; a.click();
      URL.revokeObjectURL(url);
    } catch { setError(t("admNoServer")); } finally { setBusy(false); }
  };

  return (
    <div className="flex flex-col gap-3">
      <label className="flex flex-col gap-1 text-sm">{t("admFile")}
        <input type="file" accept=".xlsx,.csv,.txt" onChange={(e) => { setFile(e.target.files?.[0] ?? null); setRows(null); setError(""); }} />
      </label>
      <div className="grid gap-2 sm:grid-cols-3">
        <Input value={address} onChange={(e) => setAddress(e.target.value)} placeholder={t("admAddress")} maxLength={120} />
        <Input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder={t("admPhone")} maxLength={60} />
        <Input value={term} onChange={(e) => setTerm(e.target.value)} placeholder={t("admTerm")} maxLength={100} />
      </div>
      <div className="flex flex-wrap gap-2">
        <Button type="button" disabled={busy || !file} onClick={() => send(true)}>{t("admCheck")}</Button>
        <Button type="button" disabled={busy || !file || !rows} onClick={() => send(false)}>{t("admDownload")}</Button>
      </div>
      {error ? <Notice tone="error">{error}</Notice> : null}
      {warnings.length ? <Notice tone="error">{warnings.slice(0, 8).map((w) => <span key={w} className="block">{w}</span>)}{warnings.length > 8 ? t("admMore", { n: warnings.length - 8 }) : null}</Notice> : null}
      {rows ? (
        <div className="overflow-x-auto">
          <p className="m-0 text-sm font-semibold">{t("admRead", { n: rows.length })}</p>
          <table><thead><tr><th>{t("admName")}</th><th>{t("admClass")}</th><th>{t("admRoll")}</th><th>{t("admSection")}</th><th>{t("admDate")}</th></tr></thead><tbody>
            {rows.slice(0, 8).map((r, i) => <tr key={i}><td>{r.name}</td><td>{r.className || "—"}</td><td>{r.roll || "—"}</td><td>{r.section || "—"}</td><td>{r.date || "—"}</td></tr>)}
          </tbody></table>
        </div>
      ) : null}
    </div>
  );
}
