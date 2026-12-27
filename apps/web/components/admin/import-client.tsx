"use client";
import { Notice } from "@/components/ui/notice";
import { formGrid } from "@/lib/form-classes";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";

import { useState, useTransition } from "react";
import { importStudentsAction } from "@/app/admin/students/actions";
import type { ImportResult } from "@/app/admin/students/actions";
import { makeClientT, type Labels } from "@/lib/client-t";

export function ImportClient({ sections, labels }: { sections: Array<{ id: string; label: string }>; labels: Labels }) {
  const t = makeClientT(labels);
  const [text, setText] = useState("");
  const [fileName, setFileName] = useState("");
  const [sectionId, setSectionId] = useState("");
  const [result, setResult] = useState<ImportResult | null>(null);
  const [pending, start] = useTransition();

  async function onFile(file: File | undefined) {
    setResult(null);
    if (!file) return;
    if (file.size > 1_000_000) {
      setText("");
      setResult({ ok: false, error: t("imTooLarge") });
      return;
    }
    setFileName(file.name);
    setText(await file.text());
  }

  const run = (commit: boolean) => start(async () => setResult(await importStudentsAction(text, sectionId, commit)));
  const report = result && result.ok ? result : null;

  return (
    <div className={formGrid}>
      <label className="wide">{t("imFile")}
        <input type="file" accept=".csv,text/csv" onChange={(e) => onFile(e.target.files?.[0])} />
      </label>
      <label>{t("imEnroll")}
        <Select value={sectionId} onChange={(e) => { setSectionId(e.target.value); setResult(null); }}>
          <option value="">{t("imNoEnroll")}</option>
          {sections.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
        </Select>
      </label>
      <Button type="button" disabled={!text || pending} onClick={() => run(false)}>
        {pending ? t("imChecking") : t("imPreview")}
      </Button>

      {result && !result.ok ? <Notice tone="error" className="md:col-span-2">{result.error}</Notice> : null}

      {report ? (
        <div className="wide grid gap-3">
          <p role="status" className={report.committed ? "text-ok" : "text-fg-muted"}>
            {report.committed
              ? t("imDone", { n: report.validCount }) + (report.errors.length ? t("imSkipped", { n: report.errors.length }) : "")
              : t("imReady", { file: fileName, valid: report.validCount, total: report.total })}
          </p>
          {report.errors.length ? (
            <div className="overflow-x-auto">
              <table><thead><tr><th>{t("imLine")}</th><th>{t("imProblem")}</th></tr></thead>
                <tbody>{report.errors.map((e, i) => <tr key={i}><td>{e.line}</td><td>{e.message}</td></tr>)}</tbody></table>
            </div>
          ) : null}
          {report.preview.length && !report.committed ? (
            <div className="overflow-x-auto">
              <table><thead><tr><th>{t("imLine")}</th><th>{t("imId")}</th><th>{t("imStudent")}</th><th>{t("imGuardian")}</th></tr></thead>
                <tbody>{report.preview.map((r) => <tr key={r.line}><td>{r.line}</td><td>{r.studentNumber}</td><td>{r.name}</td><td>{r.guardian ?? "—"}</td></tr>)}</tbody></table>
              {report.validCount > report.preview.length ? <p className="m-0 text-xs text-fg-muted">{t("imShowing", { n: report.preview.length })}</p> : null}
            </div>
          ) : null}
          {!report.committed && report.validCount > 0 ? (
            <Button type="button" disabled={pending} onClick={() => run(true)}>
              {pending ? t("imImporting") : t("imImport", { n: report.validCount })}
            </Button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
