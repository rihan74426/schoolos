import type { T } from "@/lib/t";

// The database stores the kind, never the sentence; the words come from the shared translations (notice_<KIND>).
const KINDS = new Set(["TASK_INVITED", "TASK_WITHDRAWN", "TASK_ACCEPTED", "TASK_DECLINED", "TASK_RELEASED", "TASK_COMPLETED", "TASK_CANCELLED", "TASK_DUE", "APPLICATION_RECEIVED", "DUTY_ASSIGNED", "DUTY_REMOVED"]);
export const noticeText = (kind: string, t: T) => t(KINDS.has(kind) ? `notice_${kind}` : "notice_OTHER");
