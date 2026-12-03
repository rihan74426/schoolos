"use client";

import { useActionState, useState } from "react";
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
  send, preview, nonce, grades, sections,
}: {
  send: (s: State, fd: FormData) => Promise<State>;
  preview: (s: State, fd: FormData) => Promise<State>;
  nonce: string;
  grades: Option[];
  sections: Option[];
}) {
  const [sent, sendAction] = useActionState(send, null);
  const [previewed, previewAction] = useActionState(preview, null);
  // Controlled, because React resets uncontrolled fields after every action, which would erase a draft on an error.
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [audience, setAudience] = useState("ALL");
  const [sms, setSms] = useState(false);
  const [cleared, setCleared] = useState<State>(null);
  if (sent?.ok && sent !== cleared) { // clear the draft once per successful send (adjusting state during render)
    setCleared(sent);
    setTitle(""); setBody(""); setAudience("ALL"); setSms(false);
  }
  return (
    <form action={sendAction} className={formGrid}>
      <input type="hidden" name="nonce" value={nonce} />
      <label>Title<Input name="title" maxLength={120} required value={title} onChange={(e) => setTitle(e.target.value)} /></label>
      <label>Message (up to 500 characters)<Textarea name="body" rows={4} maxLength={500} required value={body} onChange={(e) => setBody(e.target.value)} /></label>
      <label>Send to
        <Select name="audience" value={audience} onChange={(e) => setAudience(e.target.value)}>
          <option value="ALL">Everyone</option>
          {grades.length ? <optgroup label="A whole class">{grades.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</optgroup> : null}
          {sections.length ? <optgroup label="One section">{sections.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</optgroup> : null}
        </Select>
      </label>
      <label className="flex items-center gap-2"><input type="checkbox" name="sendSms" className="size-5" checked={sms} onChange={(e) => setSms(e.target.checked)} /> Also send as SMS (only guardians who agreed to SMS)</label>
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
