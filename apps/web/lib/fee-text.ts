import type { T } from "@/lib/t";

const METHOD_KEYS: Record<string, string> = { CASH: "feeCash", BANK: "feeBank", BKASH: "feeBkash", NAGAD: "feeNagad", OTHER: "feeOther" };

/** Payment method in the reader's language; an unknown value prints as it is. */
export function methodLabel(t: T, method: string): string {
  const key = METHOD_KEYS[method];
  return key ? t(key) : method;
}

/** Invoice status in the reader's language. */
export function invoiceStatusLabel(t: T, status: string, overdue: boolean): string {
  if (status === "VOID") return t("feeVoid");
  if (status === "PAID") return t("feePaid");
  return overdue ? t("feeOverdue") : t("feeOpen");
}
