import mongoose from 'mongoose';
import { tenantPlugin } from '../tenant-plugin.js';

const { ObjectId } = mongoose.Schema.Types;

// One goal in one person's plan for a week (key = the Saturday it starts) or a month (key = YYYY-MM).
// Set by the person (SELF) or by a leader for them (ASSIGNED). Only the owner marks it done.
const schema = new mongoose.Schema({
  membershipId: { type: ObjectId, required: true },
  period: { type: String, enum: ['WEEK', 'MONTH'], required: true },
  periodKey: { type: String, required: true },
  title: { type: String, required: true, trim: true, maxlength: 140 },
  titleKey: { type: String, required: true },
  plannedDay: { type: String, match: /^\d{4}-\d{2}-\d{2}$/ },
  source: { type: String, enum: ['SELF', 'ASSIGNED'], required: true },
  createdByMembershipId: { type: ObjectId, required: true },
  status: { type: String, enum: ['OPEN', 'DONE'], default: 'OPEN' },
  doneAt: Date,
  note: { type: String, trim: true, maxlength: 300, default: '' },
  planId: ObjectId, // set when a leader hands this goal out as part of a month plan
}, { timestamps: true });

schema.plugin(tenantPlugin);
schema.index({ institutionId: 1, membershipId: 1, period: 1, periodKey: 1, titleKey: 1 }, { unique: true }); // no twin goals
schema.index({ institutionId: 1, period: 1, periodKey: 1 });
schema.index({ institutionId: 1, planId: 1, status: 1 });

export const Goal = mongoose.models.Goal || mongoose.model('Goal', schema);
