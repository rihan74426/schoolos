/**
 * The SchoolOS platform mark. Use it for the product itself (landing, sign-in, install icon, empty states),
 * never on a school's own documents: those carry the school's logo (see school-logo.tsx and server/logo.ts).
 */
export function BrandMark({ className = "h-9 w-auto" }: { className?: string }) {
  // eslint-disable-next-line @next/next/no-img-element -- small static file under /brand, cached by the service worker
  return <img src="/brand/schoolos-mark.png" alt="" width={742} height={462} className={className} />;
}

export function BrandLockup({ className = "" }: { className?: string }) {
  return (
    <span className={`inline-flex items-center gap-2 font-bold ${className}`}>
      <BrandMark />
      <span>{"SchoolOS"}</span>
    </span>
  );
}
