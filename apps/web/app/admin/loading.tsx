import { Skeleton } from "@/components/ui/skeleton";

import { getMessages } from "@/lib/locale";
import { makeT } from "@/lib/t";

export default async function AdminLoading() {
  const t = makeT(await getMessages());
  return (
    <div role="status" aria-label={t("ldLoading")} className="grid gap-4">
      <Skeleton className="h-8 w-48" />
      <Skeleton className="h-4 w-72 max-w-full" />
      <div className="grid grid-cols-1 gap-3 xs:grid-cols-2 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-28" />)}
      </div>
      <Skeleton className="h-64" />
    </div>
  );
}
