import mongoose from "mongoose";
import { tenantPlugin } from "../tenant-plugin.js";

// One closed cash-book day: the totals at the moment of closing (YYYY-MM-DD, Asia/Dhaka).
// A closed day takes no new payment or reversal until a leader reopens it.
const schema = new mongoose.Schema(
  {
    date: { type: String, required: true },
    netMinor: { type: Number, required: true },
    cashMinor: { type: Number, required: true },
    paymentCount: { type: Number, required: true, min: 0 },
    closedByMembershipId: { type: mongoose.Schema.Types.ObjectId },
  },
  { timestamps: true },
);

schema.plugin(tenantPlugin);
schema.index({ institutionId: 1, date: 1 }, { unique: true });

export const CashClose = mongoose.models.CashClose || mongoose.model("CashClose", schema);
