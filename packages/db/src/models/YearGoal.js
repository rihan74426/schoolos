import mongoose from 'mongoose';
import { tenantPlugin } from '../tenant-plugin.js';

const { ObjectId } = mongoose.Schema.Types;

// A long-term goal for one academic year, set by the founders. Progress is not stored: it is counted from the goals of the plans linked to it.
const schema = new mongoose.Schema({
  academicYearId: { type: ObjectId, required: true },
  title: { type: String, required: true, trim: true, maxlength: 140 },
  description: { type: String, trim: true, maxlength: 1000, default: '' },
  status: { type: String, enum: ['OPEN', 'ACHIEVED'], default: 'OPEN' },
  createdByMembershipId: { type: ObjectId, required: true },
  version: { type: Number, default: 0 },
}, { timestamps: true });

schema.plugin(tenantPlugin);
schema.index({ institutionId: 1, academicYearId: 1, createdAt: 1 });

export const YearGoal = mongoose.models.YearGoal || mongoose.model('YearGoal', schema);
