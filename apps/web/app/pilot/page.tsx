import type { Metadata } from "next";
import { LegalPage } from "@/components/legal-page";

export const metadata: Metadata = { title: "pilot" };

export default function Page(props: { searchParams: Promise<{ lang?: string }> }) {
  return <LegalPage kind="pilot" searchParams={props.searchParams} />;
}
