import type { Metadata } from "next";
import { LegalPage } from "@/components/legal-page";

export const metadata: Metadata = { title: "privacy" };

export default function Page(props: { searchParams: Promise<{ lang?: string }> }) {
  return <LegalPage kind="privacy" searchParams={props.searchParams} />;
}
