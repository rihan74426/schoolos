import mongoose from "mongoose";
import { tenantPlugin } from "../tenant-plugin.js";

// One row per school and cash-book day. Every payment or reversal that lands on the day bumps `writes` while the day is open;
// closing the day flips `closed` only if `writes` is still the value the close read. So a payment and a close can never both
// win on the same numbers (a guarded write, not a check-then-write). `writes` is never reset, reopening only clears `closed`.
const schema = new mongoose.Schema({
  date: { type: String, required: true },
  writes: { type: Number, default: 0 },
  closed: { type: Boolean, default: false },
});

schema.plugin(tenantPlugin);
schema.index({ institutionId: 1, date: 1 }, { unique: true });

export const CashDayGuard = mongoose.models.CashDayGuard || mongoose.model("CashDayGuard", schema);
