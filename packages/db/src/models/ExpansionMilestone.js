import mongoose from 'mongoose';
import { tenantPlugin } from '../tenant-plugin.js';

const { ObjectId } = mongoose.Schema.Types;

// One step of the expansion plan: open a new campus, add a department, add classes, and so on.
// `campusId` is optional: a step for a campus that does not exist yet has none.
const schema = new mongoose.Schema({
  title: { type: String, required: true, trim: true, maxlength: 140 },
  kind: { type: String, enum: ['NEW_CAMPUS', 'NEW_DEPARTMENT', 'NEW_CLASSES', 'OTHER'], default: 'OTHER' },
  campusId: { type: ObjectId, default: null },
  dueOn: { type: String, default: '' }, // YYYY-MM-DD, school day
  status: { type: String, enum: ['PLANNED', 'IN_PROGRESS', 'DONE'], default: 'PLANNED' },
  note: { type: String, trim: true, maxlength: 300, default: '' },
  doneAt: { type: Date, default: null },
  createdByMembershipId: { type: ObjectId, required: true },
  version: { type: Number, default: 0 },
}, { timestamps: true });

schema.plugin(tenantPlugin);
schema.index({ institutionId: 1, status: 1, dueOn: 1 });

export const ExpansionMilestone = mongoose.models.ExpansionMilestone || mongoose.model('ExpansionMilestone', schema);
