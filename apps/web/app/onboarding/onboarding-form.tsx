"use client";

import { useActionState } from "react";
import { useActionMessage } from "@/components/action-messages";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { createFirstInstitutionAction } from "./actions";

type Labels = { name: string; locale: string; preset: string; school: string; madrasa: string; hint: string; creating: string; create: string; en: string; bn: string; ar: string };

export function OnboardingForm({ labels }: { labels: Labels }) {
  const [state, formAction, pending] = useActionState(createFirstInstitutionAction, null);
  const tr = useActionMessage();

  return (
    <form action={formAction} className="mt-6 grid gap-4">
      <label htmlFor="institution-name" className="grid gap-1 text-sm font-medium text-fg">
        {labels.name}
        <Input id="institution-name" name="name" required minLength={2} maxLength={120} />
      </label>
      <label htmlFor="institution-locale" className="grid gap-1 text-sm font-medium text-fg">
        {labels.locale}
        <Select id="institution-locale" name="locale" defaultValue="en">
          <option value="en">{labels.en}</option>
          <option value="bn">{labels.bn}</option>
          <option value="ar">{labels.ar}</option>
        </Select>
      </label>
      <label htmlFor="institution-preset" className="grid gap-1 text-sm font-medium text-fg">
        {labels.preset}
        <Select id="institution-preset" name="preset" defaultValue="bd-school">
          <option value="bd-school">{labels.school}</option>
          <option value="bd-madrasa">{labels.madrasa}</option>
        </Select>
      </label>
      <p className="m-0 text-xs text-fg-muted">{labels.hint}</p>
      {state?.error ? <p role="alert" className="m-0 rounded-[10px] bg-[color-mix(in_srgb,var(--err)_12%,transparent)] px-3 py-2 text-sm text-err">{tr(state.error)}</p> : null}
      <Button type="submit" disabled={pending} className="w-full">{pending ? labels.creating : labels.create}</Button>
    </form>
  );
}
