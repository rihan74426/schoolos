"use client";

import { useState } from "react";
import { PaperScopeFields } from "@/components/admin/paper-scope-fields";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { makeClientT, type Labels } from "@/lib/client-t";
import type { PaperChoices } from "@/lib/paper-choices";

type Option = { id: string; label: string };

/** Only one starting structure can be chosen. Template and pattern values previously overrode visible form fields. */
export function PaperCreateFields({ choices, patterns, templates, labels }: {
  choices: PaperChoices;
  patterns: Option[];
  templates: Option[];
  labels: Labels;
}) {
  const t = makeClientT(labels);
  const [start, setStart] = useState("");
  const template = start.startsWith("t:");
  const pattern = start.startsWith("p:");
  const manual = !template && !pattern;
  return (
    <>
      <div className="grid gap-3 sm:grid-cols-2">
        <PaperScopeFields choices={choices} labels={{ className: t("pplClass"), subject: t("pplSubject"), choose: t("pplChoose") }} />
        <label className="grid gap-1 text-sm font-medium sm:col-span-2">{t("pplExamName")}
          <Input name="examName" required maxLength={200} />
        </label>
      </div>
      <label className="grid gap-1 text-sm font-medium">{t("pplStart")}
        <Select value={start} onChange={(e) => setStart(e.target.value)}>
          <option value="">{t("pplStartManual")}</option>
          <optgroup label={t("pplBuiltInPatterns")}>
            <option value="p:auto">{t("ppPatternAuto")}</option>
            {patterns.map((p) => <option key={p.id} value={`p:${p.id}`}>{p.label}</option>)}
          </optgroup>
          {templates.length ? <optgroup label={t("pplTemplates")}>
            {templates.map((p) => <option key={p.id} value={`t:${p.id}`}>{p.label}</option>)}
          </optgroup> : null}
        </Select>
      </label>
      <input type="hidden" name="templateId" value={template ? start.slice(2) : ""} />
      <input type="hidden" name="patternId" value={pattern ? start.slice(2) : ""} />
      {manual ? null : <p className="m-0 text-sm text-fg-muted">{t(template ? "pplTemplateHint" : "pplPatternHint")}</p>}
      <fieldset disabled={!manual} className={manual ? "m-0 grid min-w-0 gap-3 border-0 p-0 sm:grid-cols-3" : "hidden"}>
        <label className="grid gap-1 text-sm font-medium">{t("pplLanguage")}
          <Select name="lang" defaultValue="bn">
            <option value="bn">{t("pplBangla")}</option><option value="en">{t("pplEnglish")}</option><option value="ar">{t("pplArabic")}</option>
          </Select>
        </label>
        <label className="grid gap-1 text-sm font-medium">{t("pplLayout")}
          <Select name="layout" defaultValue="WRITTEN"><option value="WRITTEN">{t("pplWritten")}</option><option value="ORAL">{t("pplOral")}</option></Select>
        </label>
        <label className="grid gap-1 text-sm font-medium">{t("pplFullMarks")}
          <Input name="fullMarks" type="number" min={1} max={1000} defaultValue={100} required />
        </label>
      </fieldset>
      {!manual ? <><input type="hidden" name="lang" value="bn" /><input type="hidden" name="layout" value="WRITTEN" /><input type="hidden" name="fullMarks" value="100" /></> : null}
      <fieldset disabled={template} className={template ? "hidden" : "m-0 grid min-w-0 border-0 p-0 sm:max-w-48"}>
        <label className="grid gap-1 text-sm font-medium">{t("pplMinutes")}
          <Input name="durationMinutes" type="number" min={0} max={600} defaultValue={150} required />
        </label>
      </fieldset>
      {template ? <input type="hidden" name="durationMinutes" value="150" /> : null}
    </>
  );
}
