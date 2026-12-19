import mongoose from 'mongoose';
import { tenantPlugin } from '../tenant-plugin.js';

const { ObjectId } = mongoose.Schema.Types;

// The plan for one month of an academic year. DRAFT is seen by leadership only; ON_BOARD (pushed to the front board)
// is what vice principals work from; CLOSED is history. The goals handed to teachers are Goal rows with this planId.
const schema = new mongoose.Schema({
  academicYearId: { type: ObjectId, required: true },
  month: { type: String, required: true, match: /^\d{4}-(0[1-9]|1[0-2])$/ },
  title: { type: String, required: true, trim: true, maxlength: 140 },
  summary: { type: String, trim: true, maxlength: 2000, default: '' },
  yearGoalId: ObjectId,
  status: { type: String, enum: ['DRAFT', 'ON_BOARD', 'CLOSED'], default: 'DRAFT' },
  boardedAt: Date,
  boardedByMembershipId: ObjectId,
  createdByMembershipId: { type: ObjectId, required: true },
  version: { type: Number, default: 0 },
}, { timestamps: true });

schema.plugin(tenantPlugin);
schema.index({ institutionId: 1, academicYearId: 1, month: 1 }, { unique: true }); // one plan per month
schema.index({ institutionId: 1, status: 1 });

export const MonthPlan = mongoose.models.MonthPlan || mongoose.model('MonthPlan', schema);
