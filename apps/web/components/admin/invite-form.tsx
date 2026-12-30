"use client";
import { Notice } from "@/components/ui/notice";
import { formGrid } from "@/lib/form-classes";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";

import { useState } from "react";
import { useActionState } from "react";
import { useActionMessage } from "@/components/action-messages";
import { useFormStatus } from "react-dom";
import type { InviteState } from "@/app/admin/settings/actions";
import type { InviteLabels } from "@/lib/invite-labels";

function Submit({ label, creating }: { label: string; creating: string }) {
  const { pending } = useFormStatus();
  return <Button type="submit" disabled={pending}>{pending ? creating : label}</Button>;
}

export function InviteForm({
  action,
  roles = [],
  hidden,
  submitLabel,
  labels,
}: {
  action: (state: InviteState, formData: FormData) => Promise<InviteState>;
  roles?: string[];
  /** Fixed fields (e.g. guardianId). When set, the role and note inputs are hidden. */
  hidden?: Record<string, string>;
  submitLabel: string;
  labels: InviteLabels;
}) {
  const [state, formAction] = useActionState(action, null);
  const tr = useActionMessage();
  const [copied, setCopied] = useState(false);
  const canShare = typeof navigator !== "undefined" && "share" in navigator;

  async function copy() {
    if (!state?.link) return;
    try {
      await navigator.clipboard.writeText(state.link);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  return (
    <form action={formAction} className={formGrid}>
      {hidden ? Object.entries(hidden).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />) : (
        <>
          <label>{labels.role}
            <Select name="role" defaultValue="TEACHER">
              {roles.map((r) => <option key={r} value={r}>{labels.roles[r] ?? r}</option>)}
            </Select>
          </label>
          <label>{labels.note}
            <Input name="inviteeNote" maxLength={80} placeholder={labels.notePh} />
          </label>
        </>
      )}
      <Submit label={submitLabel} creating={labels.creating} />
      {state ? <Notice tone={state.ok ? "ok" : "error"}>{tr(state.message)}</Notice> : null}
      {state?.ok && state.link ? (
        <div className="wide grid gap-2">
          <Input readOnly value={state.link} aria-label={labels.link} onFocus={(e) => e.currentTarget.select()} />
          <div className="flex flex-wrap gap-2">
            <Button type="button" onClick={copy}>{copied ? labels.copied : labels.copy}</Button>
            <a className={buttonVariants({ variant: "secondary" })} target="_blank" rel="noopener noreferrer" href={`https://wa.me/?text=${encodeURIComponent(state.shareText ?? state.link)}`}>{labels.whatsapp}</a>
            {canShare ? (
              <Button type="button" onClick={() => navigator.share({ text: state.shareText, url: state.link }).catch(() => null)}>
                {labels.share}
              </Button>
            ) : null}
          </div>
        </div>
      ) : null}
    </form>
  );
}
