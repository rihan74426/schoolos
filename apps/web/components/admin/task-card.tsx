import { ActionForm } from "@/components/admin/action-form";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { acceptAction, cancelAction, completeAction, declineAction, inviteAction, releaseAction, startAction, withdrawAction } from "@/app/admin/tasks/actions";
import { availabilityText } from "@/lib/availability";
import type { StaffView, TaskView } from "@/server/tasks";
import type { T } from "@/lib/t";

const tone = { UNASSIGNED: "muted", AWAITING: "warn", ACCEPTED: "brand", IN_PROGRESS: "brand", COMPLETED: "ok", CANCELLED: "muted" } as const;
const row = "flex flex-wrap items-center gap-2";
const one = (id: string) => <input type="hidden" name="taskId" value={id} />;

function personName(staff: StaffView[], id: string | null, t: T) {
  if (!id) return "";
  const s = staff.find((x) => x.membershipId === id);
  return s?.name ?? t(`role_${s?.role ?? "TEACHER"}`);
}

/** One task. `manage` shows the admin controls; `mine` shows what the signed-in person may do with their own work. */
export function TaskCard({ task, staff, t, manage, me }: { task: TaskView; staff: StaffView[]; t: T; manage: boolean; me: string }) {
  const mine = task.assigneeMembershipId === me;
  const offeredToMe = task.status === "AWAITING" && task.offerMembershipId === me && !task.offerExpired;
  const finished = task.status === "COMPLETED" || task.status === "CANCELLED";
  const invitable = manage && (task.status === "UNASSIGNED" || task.status === "AWAITING");
  return (
    <li className="grid gap-3 rounded-card border border-line bg-surface p-4 shadow-card">
      <div className="grid gap-1">
        <div className={row}>
          <strong className="text-base text-fg">{task.title}</strong>
          <Badge tone={tone[task.status as keyof typeof tone] ?? "muted"}>{t(`taskStatus_${task.status}`)}</Badge>
          {task.overdue ? <Badge tone="err">{t("taskOverdue")}</Badge> : null}
          {task.waitingDays ? <Badge tone={task.waitingDays >= 3 ? "err" : "warn"}>{t(task.status === "AWAITING" ? "taskWaitingAnswer" : "taskWaitingOwner", { n: task.waitingDays })}</Badge> : null}
          {task.priority === "HIGH" ? <Badge tone="warn">{t("taskPriority_HIGH")}</Badge> : null}
        </div>
        <p className="m-0 text-xs text-fg-muted">
          {[task.dueDay ? `${task.dueDay}${task.dueTime ? ` ${task.dueTime}` : ""}` : "", task.category,
            task.assigneeMembershipId ? t("taskAssignedTo", { name: personName(staff, task.assigneeMembershipId, t) || t("taskMine") }) : "",
            task.offerMembershipId ? `${t("taskInvitedTo", { name: personName(staff, task.offerMembershipId, t) || "…" })}${task.offerExpired ? ` (${t("taskInviteExpired")})` : ""}` : ""]
            .filter(Boolean).join(" · ")}
        </p>
        {task.description ? <p className="m-0 whitespace-pre-line text-sm text-fg">{task.description}</p> : null}
      </div>
      {offeredToMe ? (
        <div className={row}>
          <ActionForm action={acceptAction} submitLabel={t("taskAccept")} pendingLabel={t("taskSaving")} className={row}>{one(task.id)}</ActionForm>
          <ActionForm action={declineAction} submitLabel={t("taskDecline")} pendingLabel={t("taskSaving")} variant="secondary" className={row}>
            {one(task.id)}
            <label className="sr-only" htmlFor={`r-${task.id}`}>{t("taskReason")}</label>
            <Input id={`r-${task.id}`} name="reason" maxLength={200} placeholder={t("taskReason")} className="w-48" />
          </ActionForm>
        </div>
      ) : null}
      {mine && task.status === "ACCEPTED" ? <ActionForm action={startAction} submitLabel={t("taskStart")} pendingLabel={t("taskSaving")} variant="secondary" className={row}>{one(task.id)}</ActionForm> : null}
      {(mine || manage) && (task.status === "ACCEPTED" || task.status === "IN_PROGRESS") ? <ActionForm action={completeAction} submitLabel={t("taskComplete")} pendingLabel={t("taskSaving")} className={row}>{one(task.id)}</ActionForm> : null}
      {invitable ? (
        <ActionForm action={inviteAction} submitLabel={t("taskInvite")} pendingLabel={t("taskSaving")} variant="secondary" className={row}>
          {one(task.id)}
          <label className="sr-only" htmlFor={`s-${task.id}`}>{t("taskInviteTo")}</label>
          <Select id={`s-${task.id}`} name="membershipId" required defaultValue="" className="w-56">
            <option value="" disabled>{t("taskInviteTo")}</option>
            {staff.map((s) => <option key={s.membershipId} value={s.membershipId}>{s.name ?? t("taskProfilePending")} · {t(`role_${s.role}`)} · {availabilityText(s.availability, t)} · {t("taskWorkload", { open: s.workload.open, offers: s.workload.offers })}</option>)}
          </Select>
        </ActionForm>
      ) : null}
      {manage && task.status === "AWAITING" ? <ActionForm action={withdrawAction} submitLabel={t("taskWithdraw")} pendingLabel={t("taskSaving")} variant="ghost" className={row}>{one(task.id)}</ActionForm> : null}
      {manage && (task.status === "ACCEPTED" || task.status === "IN_PROGRESS") ? (
        <ActionForm action={releaseAction} submitLabel={t("taskRelease")} pendingLabel={t("taskSaving")} variant="ghost" className={row}>
          {one(task.id)}
          <label className="sr-only" htmlFor={`x-${task.id}`}>{t("taskReason")}</label>
          <Input id={`x-${task.id}`} name="reason" maxLength={200} placeholder={t("taskReason")} className="w-48" />
        </ActionForm>
      ) : null}
      {manage && !finished ? <ActionForm action={cancelAction} submitLabel={t("taskCancel")} pendingLabel={t("taskSaving")} variant="ghost" className={row}>{one(task.id)}</ActionForm> : null}
    </li>
  );
}
