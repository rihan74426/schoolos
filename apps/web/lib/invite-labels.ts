import type { T } from "@/lib/t";

/** Text for the client-side invite form, built on the server so the form needs no language logic. */
export function inviteLabels(t: T, roles: string[] = []) {
  return {
    role: t("invRole"), note: t("invNote"), notePh: t("invNotePh"), creating: t("invCreating"), link: t("invLink"),
    copied: t("invCopied"), copy: t("invCopy"), whatsapp: t("invWhatsApp"), share: t("invShare"),
    roles: Object.fromEntries(roles.map((r) => [r, t(`role_${r}`)])) as Record<string, string>,
  };
}
export type InviteLabels = ReturnType<typeof inviteLabels>;
