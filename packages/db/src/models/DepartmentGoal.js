import mongoose from 'mongoose';
import { tenantPlugin } from '../tenant-plugin.js';

const { ObjectId } = mongoose.Schema.Types;

// An academic goal for one department in one academic year, as a number to reach (for example 25 students finishing Para 30).
// `current` moves by explicit updates; the last updates are kept so a change is never silent.
const updateSchema = new mongoose.Schema({
  value: { type: Number, required: true },
  note: { type: String, maxlength: 200, default: '' },
  byMembershipId: { type: ObjectId, required: true },
  at: { type: Date, required: true },
}, { _id: false });

const schema = new mongoose.Schema({
  academicYearId: { type: ObjectId, required: true },
  department: { type: String, required: true, trim: true, maxlength: 60 },
  title: { type: String, required: true, trim: true, maxlength: 140 },
  target: { type: Number, required: true, min: 0 },
  unit: { type: String, trim: true, maxlength: 20, default: '' },
  current: { type: Number, default: 0, min: 0 },
  updates: { type: [updateSchema], default: [] },
  createdByMembershipId: { type: ObjectId, required: true },
  version: { type: Number, default: 0 },
}, { timestamps: true });

schema.plugin(tenantPlugin);
schema.index({ institutionId: 1, academicYearId: 1, department: 1, createdAt: 1 });

export const DepartmentGoal = mongoose.models.DepartmentGoal || mongoose.model('DepartmentGoal', schema);
