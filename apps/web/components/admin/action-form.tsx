"use client";

import type { ReactNode } from "react";
import { useActionState } from "react";
import { useFormStatus } from "react-dom";
import { useActionMessage } from "@/components/action-messages";
import { Button } from "@/components/ui/button";
import { formGrid } from "@/lib/form-classes";
import { cn } from "@/lib/utils";

type State = { ok: boolean; message: string } | null;

function Submit({ label, pendingLabel, variant, disabled, hint }: { label: string; pendingLabel: string; variant?: "primary" | "secondary" | "ghost" | "danger"; disabled?: boolean; hint?: string }) {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" variant={variant} disabled={pending || disabled} title={disabled ? hint : undefined} className="justify-self-start">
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
  disabled,
  hint,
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
  /** Disables the button (for example while the page has unsaved edits). `hint` explains why. */
  disabled?: boolean;
  hint?: string;
}) {
  const [state, formAction] = useActionState(action, null);
  const tr = useActionMessage();
  return (
    <form action={formAction} className={className} onSubmit={confirm ? (e) => { if (!window.confirm(confirm)) e.preventDefault(); } : undefined}>
      {children}
      <Submit label={submitLabel} pendingLabel={pendingLabel ?? submitLabel} variant={variant} disabled={disabled} hint={hint} />
      {state ? (
        <p role={state.ok ? "status" : "alert"} className={cn("m-0 rounded-[10px] px-3 py-2 text-sm", state.ok ? "bg-[color-mix(in_srgb,var(--ok)_12%,transparent)] text-ok" : "bg-[color-mix(in_srgb,var(--err)_12%,transparent)] text-err")}>
          {tr(state.message)}
        </p>
      ) : null}
    </form>
  );
}
