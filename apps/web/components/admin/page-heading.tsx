import { cookies } from "next/headers";
import { locales } from "@schoolos/i18n";
import { pickLocale } from "@/lib/locale-pick";

export async function PageHeading({ title, description }: { title: string; description: string }) {
  const store = await cookies();
  const eyebrow = (locales[pickLocale((n) => store.get(n)?.value)] as Record<string, string>).administration;
  return (
    <div className="mb-6 sm:mb-7">
      <p className="m-0 mb-2 text-xs font-bold text-fg-muted">{eyebrow}</p>
      <h1 className="m-0 mb-1.5 text-[clamp(22px,4vw,28px)] font-bold tracking-tight text-fg">{title}</h1>
      <p className="m-0 text-sm text-fg-muted">{description}</p>
    </div>
  );
}
