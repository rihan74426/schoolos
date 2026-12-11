"use client";

import { useActionState, useRef, useState } from "react";
import { NOTICE_SMS_DEFAULT, NOTICE_SMS_MAX_SEGMENTS, NOTICE_STARTERS, renderTemplate, smsSegments } from "@schoolos/core";
import { useFormStatus } from "react-dom";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { formGrid } from "@/lib/form-classes";
import { cn } from "@/lib/utils";

type State = { ok: boolean; message: string } | null;
type Option = { value: string; label: string };

const box = (state: State) =>
  cn("m-0 rounded-[10px] px-3 py-2 text-sm", state?.ok ? "bg-[color-mix(in_srgb,var(--ok)_12%,transparent)] text-ok" : "bg-[color-mix(in_srgb,var(--err)_12%,transparent)] text-err");

export function NoticeComposer({
  send, preview, nonce, grades, sections, schoolName,
}: {
  send: (s: State, fd: FormData) => Promise<State>;
  preview: (s: State, fd: FormData) => Promise<State>;
  nonce: string;
  grades: Option[];
  sections: Option[];
  schoolName: string;
}) {
  const [sent, sendAction] = useActionState(send, null);
  const [previewed, previewAction] = useActionState(preview, null);
  // Controlled, because React resets uncontrolled fields after every action, which would erase a draft on an error.
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [audience, setAudience] = useState("ALL");
  const [sms, setSms] = useState(false);
  const [customSms, setCustomSms] = useState(false);
  const [smsText, setSmsText] = useState(NOTICE_SMS_DEFAULT);
  const smsRef = useRef<HTMLTextAreaElement>(null);
  const [cleared, setCleared] = useState<State>(null);
  if (sent?.ok && sent !== cleared) { // clear the draft once per successful send (adjusting state during render)
    setCleared(sent);
    setTitle(""); setBody(""); setAudience("ALL"); setSms(false); setCustomSms(false); setSmsText(NOTICE_SMS_DEFAULT);
  }
  // What parents will actually receive, counted the way carriers count it (Bangla is Unicode: 70 characters per segment).
  const smsPreview = renderTemplate(customSms ? smsText || NOTICE_SMS_DEFAULT : NOTICE_SMS_DEFAULT, { school: schoolName, title, body });
  const count = smsSegments(smsPreview);
  const overLimit = customSms && count.segments > NOTICE_SMS_MAX_SEGMENTS;

  const applyStarter = (value: string) => {
    const [key, lang] = value.split(":");
    const found = NOTICE_STARTERS.find((x) => x.key === key);
    const text = found?.[lang === "bn" ? "bn" : "en"];
    if (!text) return;
    setTitle(text.title); setBody(text.body); setSmsText(text.sms); setCustomSms(text.sms !== NOTICE_SMS_DEFAULT);
  };
  const insertToken = (token: string) => {
    const el = smsRef.current;
    const at = el?.selectionStart ?? smsText.length;
    const end = el?.selectionEnd ?? at;
    setSmsText(smsText.slice(0, at) + token + smsText.slice(end));
    requestAnimationFrame(() => { el?.focus(); el?.setSelectionRange(at + token.length, at + token.length); });
  };

  return (
    <form action={sendAction} className={formGrid}>
      <label>Start from a template (optional)
        <Select defaultValue="" onChange={(e) => { applyStarter(e.target.value); e.target.value = ""; }}>
          <option value="">Choose to fill the fields, then edit</option>
          <optgroup label="English">{NOTICE_STARTERS.map((x) => <option key={`${x.key}:en`} value={`${x.key}:en`}>{x.en.title}</option>)}</optgroup>
          <optgroup label="বাংলা">{NOTICE_STARTERS.map((x) => <option key={`${x.key}:bn`} value={`${x.key}:bn`}>{x.bn.title}</option>)}</optgroup>
        </Select>
      </label>
      <input type="hidden" name="nonce" value={nonce} />
      <label>Title<Input name="title" maxLength={120} required value={title} onChange={(e) => setTitle(e.target.value)} /></label>
      <label>Message (guardians see this in the app)<Textarea name="body" rows={5} maxLength={500} required value={body} onChange={(e) => setBody(e.target.value)} /><small className="text-xs text-fg-muted">{body.length}/500</small></label>
      <label>Send to
        <Select name="audience" value={audience} onChange={(e) => setAudience(e.target.value)}>
          <option value="ALL">Everyone</option>
          {grades.length ? <optgroup label="A whole class">{grades.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</optgroup> : null}
          {sections.length ? <optgroup label="One section">{sections.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</optgroup> : null}
        </Select>
      </label>
      <label className="flex items-center gap-2"><input type="checkbox" name="sendSms" className="size-5" checked={sms} onChange={(e) => setSms(e.target.checked)} /> Also send as SMS (only guardians who agreed to SMS)</label>
      {sms ? (
        <fieldset className="grid gap-3 rounded-card border border-line p-3">
          <legend className="px-1 text-sm font-semibold">SMS</legend>
          <label className="flex items-center gap-2"><input type="checkbox" name="customSms" className="size-5" checked={customSms} onChange={(e) => setCustomSms(e.target.checked)} /> Write my own SMS wording</label>
          {customSms ? (
            <div className="grid gap-2">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="text-fg-muted">Insert:</span>
                {["{school}", "{title}", "{body}"].map((t) => <Button key={t} type="button" variant="secondary" size="sm" onClick={() => insertToken(t)}>{t}</Button>)}
              </div>
              <Textarea ref={smsRef} name="smsText" rows={3} maxLength={500} aria-label="SMS wording" value={smsText} onChange={(e) => setSmsText(e.target.value)} />
            </div>
          ) : <p className="m-0 text-xs text-fg-muted">Standard wording: school name, title and message in one SMS.</p>}
          <div aria-label="SMS preview" className="max-w-sm rounded-2xl rounded-es-sm bg-surface-2 p-3 text-sm leading-relaxed">{smsPreview || "…"}</div>
          <p role="status" className={cn("m-0 text-xs", overLimit ? "font-semibold text-err" : "text-fg-muted")}>
            {count.length} characters, {count.segments} SMS segment(s), {count.encoding === "UNICODE" ? "Bangla/Unicode: 70 characters per segment" : "English: 160 characters per segment"}.
            {overLimit ? ` Keep it to ${NOTICE_SMS_MAX_SEGMENTS} segments or fewer.` : ""}
          </p>
        </fieldset>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <SendButton />
        <PreviewButton formAction={previewAction} />
      </div>
      {previewed ? <p role="status" className={box(previewed)}>{previewed.message}</p> : null}
      {sent ? <p role={sent.ok ? "status" : "alert"} className={box(sent)}>{sent.message}</p> : null}
    </form>
  );
}

function SendButton() {
  const { pending } = useFormStatus();
  return <Button type="submit" disabled={pending}>{pending ? "Working…" : "Send"}</Button>;
}

function PreviewButton({ formAction }: { formAction: (fd: FormData) => void }) {
  const { pending } = useFormStatus();
  return <Button type="submit" variant="secondary" disabled={pending} formAction={formAction}>Preview recipients</Button>;
}
