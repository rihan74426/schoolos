import type { Metadata } from "next";
import { connectDb } from "@schoolos/db";
import { ActionForm } from "@/components/admin/action-form";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { getPublicForm } from "@/server/public-admission";
import { applyAction } from "./actions";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Apply for admission", referrer: "no-referrer" };

export default async function ApplyPage(props: { params: Promise<{ slug: string }> }) {
  const { slug } = await props.params;
  await connectDb();
  const form = await getPublicForm(slug);
  if (!form) {
    return (
      <main className="grid min-h-dvh place-items-center bg-bg p-4">
        <Card className="mx-auto grid w-full max-w-md gap-3 p-6">
          <h1 className="m-0 text-xl font-bold">Admission form not available</h1>
          <p className="m-0 text-sm text-fg-muted">This school is not taking online applications. Please contact the school office.</p>
        </Card>
      </main>
    );
  }
  return (
    <main className="mx-auto grid min-h-dvh max-w-xl content-start gap-4 bg-bg p-4">
      <h1 className="m-0 text-xl font-bold">Apply to {form.schoolName}</h1>
      <Card>
        <ActionForm action={applyAction.bind(null, slug)} submitLabel="Send application" className="grid gap-3">
          <input type="hidden" name="token" value={form.token} />
          {/* Honeypot: people never see or fill this. */}
          <div aria-hidden="true" className="absolute -start-[9999px] h-0 w-0 overflow-hidden"><label>Website<input type="text" name="website" tabIndex={-1} autoComplete="off" /></label></div>
          <p className="m-0 text-sm font-semibold">Child</p>
          <label className="grid gap-1 text-sm font-medium">First name<Input name="firstName" required maxLength={60} /></label>
          <label className="grid gap-1 text-sm font-medium">Last name<Input name="lastName" maxLength={60} /></label>
          <label className="grid gap-1 text-sm font-medium">Date of birth<Input type="date" name="dateOfBirth" /></label>
          <label className="grid gap-1 text-sm font-medium">Class applying for<Select name="gradeLevelId" required defaultValue=""><option value="">Choose…</option>{form.classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select></label>
          <p className="m-0 mt-2 text-sm font-semibold">Parent or guardian</p>
          <label className="grid gap-1 text-sm font-medium">Full name<Input name="guardianName" required maxLength={100} /></label>
          <label className="grid gap-1 text-sm font-medium">Phone<Input name="guardianPhone" type="tel" inputMode="tel" required placeholder="01XXXXXXXXX" /></label>
          <label className="grid gap-1 text-sm font-medium">Relationship<Input name="relationship" placeholder="Father, Mother…" maxLength={40} /></label>
          <label className="grid gap-1 text-sm font-medium">Message (optional)<Textarea name="note" rows={3} maxLength={500} /></label>
          <label className="flex items-start gap-2 text-sm"><input type="checkbox" name="consent" required className="mt-1" /> I agree that {form.schoolName} may keep this information to process the application and contact me.</label>
        </ActionForm>
      </Card>
    </main>
  );
}
