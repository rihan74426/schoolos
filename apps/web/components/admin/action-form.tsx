"use client";

import type { ReactNode } from "react";
import { useActionState } from "react";
import { useFormStatus } from "react-dom";
import { Button } from "@/components/ui/button";
import { formGrid } from "@/lib/form-classes";
import { cn } from "@/lib/utils";

type State = { ok: boolean; message: string } | null;

function Submit({ label, pendingLabel, variant }: { label: string; pendingLabel: string; variant?: "primary" | "secondary" | "ghost" | "danger" }) {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" variant={variant} disabled={pending} className="justify-self-start">
      {pending ? pendingLabel : label}
    </Button>
  );
}

export function ActionForm({
  action,
  submitLabel,
  children,
  className = formGrid,
  pendingLabel,
  variant,
  confirm,
}: {
  action: (state: State, formData: FormData) => Promise<State>;
  submitLabel: string;
  children: ReactNode;
  className?: string;
  /** Shown while saving. Defaults to the button label, which is already in the reader's language. */
  pendingLabel?: string;
  variant?: "primary" | "secondary" | "ghost" | "danger";
  /** Ask before submitting (hard-to-undo changes). Cancel leaves the form untouched. */
  confirm?: string;
}) {
  const [state, formAction] = useActionState(action, null);
  return (
    <form action={formAction} className={className} onSubmit={confirm ? (e) => { if (!window.confirm(confirm)) e.preventDefault(); } : undefined}>
      {children}
      <Submit label={submitLabel} pendingLabel={pendingLabel ?? submitLabel} variant={variant} />
      {state ? (
        <p role={state.ok ? "status" : "alert"} className={cn("m-0 rounded-[10px] px-3 py-2 text-sm", state.ok ? "bg-[color-mix(in_srgb,var(--ok)_12%,transparent)] text-ok" : "bg-[color-mix(in_srgb,var(--err)_12%,transparent)] text-err")}>
          {state.message}
        </p>
      ) : null}
    </form>
  );
}
