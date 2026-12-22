// Wording of in-app notes (Bengali only). The database stores the kind, never the sentence.
export const NOTICE_BN: Record<string, string> = {
  TASK_INVITED: "আপনাকে একটি কাজের আমন্ত্রণ জানানো হয়েছে",
  TASK_WITHDRAWN: "কাজের আমন্ত্রণ প্রত্যাহার করা হয়েছে",
  TASK_ACCEPTED: "কাজটি গ্রহণ করা হয়েছে",
  TASK_DECLINED: "কাজটি গ্রহণ করা হয়নি",
  TASK_RELEASED: "কাজটি আপনার কাছ থেকে সরিয়ে নেওয়া হয়েছে",
};
export const noticeText = (kind: string) => NOTICE_BN[kind] ?? "নতুন বিজ্ঞপ্তি";
