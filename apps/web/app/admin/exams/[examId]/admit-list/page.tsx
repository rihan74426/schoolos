import Link from "next/link";
import { can } from "@schoolos/core";
import { connectDb } from "@schoolos/db";
import { PageHeading } from "@/components/admin/page-heading";
import { Card } from "@/components/ui/card";
import { resolveActiveMembership } from "@/server/auth";
import { AdmitListForm } from "./admit-list-form";

export const dynamic = "force-dynamic";

export default async function AdmitListPage(props: { params: Promise<{ examId: string }> }) {
  const { examId } = await props.params;
  const actor = await resolveActiveMembership();
  await connectDb();
  if (!can(actor.role, "exams:any-section")) return <Card className="mb-4"><p className="m-0 text-sm text-fg-muted">Your role cannot print admit cards from a list.</p></Card>;
  return (
    <>
      <PageHeading title="Admit cards from a list" description="Upload an Excel or CSV list of names. The cards use the madrasa's printed style, two per A4 page." />
      <p><Link href={`/admin/exams/${examId}`}>← Exam</Link></p>
      <Card className="mb-4">
        <h2 className="m-0 text-base font-semibold">Your list</h2>
        <p className="m-0 mb-3 text-xs text-fg-muted">
          First row = headings. Only <b>Name</b> is required. Optional columns: <b>Class</b>, <b>Roll</b>, <b>Section</b>, <b>Exam date</b> (Bangla headings such as নাম, শ্রেণি, রোল, শাখা work too). Empty fields stay as dotted lines to fill by hand.
          Class and exam date default to this exam. The list is used for printing only and is not saved.
        </p>
        <AdmitListForm examId={examId} />
      </Card>
    </>
  );
}
