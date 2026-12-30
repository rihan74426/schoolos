import mongoose from "mongoose";
import { tenantPlugin } from "../tenant-plugin.js";

// A dated school closure: every day from `from` to `to` (YYYY-MM-DD, Asia/Dhaka), both included.
const schema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true, maxlength: 80 },
    from: { type: String, required: true },
    to: { type: String, required: true },
    createdByMembershipId: { type: mongoose.Schema.Types.ObjectId },
  },
  { timestamps: true },
);

schema.plugin(tenantPlugin);
schema.index({ institutionId: 1, from: 1, title: 1 }, { unique: true });
schema.index({ institutionId: 1, to: 1 });

export const SchoolHoliday =
  mongoose.models.SchoolHoliday || mongoose.model("SchoolHoliday", schema);
