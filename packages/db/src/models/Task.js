import mongoose from 'mongoose';
import { tenantPlugin } from '../tenant-plugin.js';

const { ObjectId } = mongoose.Schema.Types;

// One piece of staff work. `assigneeMembershipId` is set ONLY by an explicit accept; `offer` is the pending
// invitation and never means ownership. `events` is the append-only offer/state history (AuditEvent mirrors it).
const eventSchema = new mongoose.Schema({
  type: { type: String, required: true, enum: ['CREATED', 'INVITED', 'ACCEPTED', 'DECLINED', 'WITHDRAWN', 'EXPIRED', 'RELEASED', 'STARTED', 'COMPLETED', 'CANCELLED', 'EDITED'] },
  byMembershipId: { type: ObjectId, required: true },
  targetMembershipId: ObjectId,
  reason: { type: String, maxlength: 200 },
  at: { type: Date, required: true },
}, { _id: false });

const schema = new mongoose.Schema({
  title: { type: String, required: true, trim: true, maxlength: 120 },
  description: { type: String, trim: true, maxlength: 2000, default: '' },
  category: { type: String, trim: true, maxlength: 40, default: '' },
  priority: { type: String, enum: ['LOW', 'NORMAL', 'HIGH'], default: 'NORMAL' },
  dueDay: { type: String, match: /^\d{4}-\d{2}-\d{2}$/ }, // school day, Asia/Dhaka
  dueRemindedOn: { type: String }, // last school day the assignee got a due/overdue note (one per day)
  dueTime: { type: String, match: /^([01]\d|2[0-3]):[0-5]\d$/ },
  status: { type: String, required: true, enum: ['UNASSIGNED', 'AWAITING', 'ACCEPTED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED'], default: 'UNASSIGNED' },
  createdByMembershipId: { type: ObjectId, required: true },
  assigneeMembershipId: ObjectId,
  offer: { membershipId: ObjectId, offeredAt: Date, expiresAt: Date },
  acceptedAt: Date,
  completedAt: Date,
  events: { type: [eventSchema], default: [] },
  version: { type: Number, default: 0 },
}, { timestamps: true });

schema.plugin(tenantPlugin);
schema.index({ institutionId: 1, status: 1, dueDay: 1 });
schema.index({ institutionId: 1, assigneeMembershipId: 1, status: 1 });
schema.index({ institutionId: 1, 'offer.membershipId': 1, status: 1 });

export const Task = mongoose.models.Task || mongoose.model('Task', schema);
