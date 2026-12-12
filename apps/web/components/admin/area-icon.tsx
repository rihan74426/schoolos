import type { AreaId } from "@/lib/admin-nav";

const paths: Record<AreaId, string> = {
  home: "M3 11l9-8 9 8M5 10v10h5v-6h4v6h5V10",
  people: "M16 11a4 4 0 10-8 0 4 4 0 008 0zM4 21a8 8 0 0116 0",
  academic: "M2 9l10-5 10 5-10 5-10-5zM6 12v5c3 2 9 2 12 0v-5",
  finance: "M3 7h18v12H3zM3 11h18M7 15h3",
  communication: "M4 5h16v11H9l-5 4V5z",
  institution: "M4 21V8l8-5 8 5v13M9 21v-7h6v7",
};

/** Small line icon per work area. Decorative: the text label always sits next to it. */
export function AreaIcon({ id, className = "size-5" }: { id: AreaId; className?: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className={className}>
      <path d={paths[id]} />
    </svg>
  );
}
