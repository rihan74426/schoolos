import type { Metadata } from "next";
import { LegalPage } from "@/components/legal-page";

export const metadata: Metadata = { title: "data-protection" };

export default function Page(props: { searchParams: Promise<{ lang?: string }> }) {
  return <LegalPage kind="data-protection" searchParams={props.searchParams} />;
}
