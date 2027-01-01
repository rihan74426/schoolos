import mongoose from 'mongoose';
import { tenantPlugin } from '../tenant-plugin.js';

const { ObjectId } = mongoose.Schema.Types;

// A short in-app note for one staff member (a task offered to them, taken back, accepted...; a new public application). The wording is built when it is shown,
// from `kind`, so the row holds no message text. Written in the same transaction as the change it reports. Expires after 90 days.
export const NOTICE_KINDS = ['TASK_INVITED', 'TASK_WITHDRAWN', 'TASK_ACCEPTED', 'TASK_DECLINED', 'TASK_RELEASED', 'TASK_COMPLETED', 'TASK_CANCELLED', 'TASK_DUE', 'APPLICATION_RECEIVED', 'DUTY_ASSIGNED', 'DUTY_REMOVED'];

const schema = new mongoose.Schema({
  recipientMembershipId: { type: ObjectId, required: true },
  kind: { type: String, required: true, enum: NOTICE_KINDS },
  entityId: { type: ObjectId, required: true }, // the task (the application for APPLICATION_RECEIVED, the exam for DUTY_*)
  title: { type: String, trim: true, maxlength: 120, default: '' }, // task title at the time
  readAt: Date,
}, { timestamps: { createdAt: true, updatedAt: false } });

schema.plugin(tenantPlugin);
schema.index({ institutionId: 1, recipientMembershipId: 1, readAt: 1, createdAt: -1 });
schema.index({ createdAt: 1 }, { expireAfterSeconds: 90 * 86400 });

export const InAppNotice = mongoose.models.InAppNotice || mongoose.model('InAppNotice', schema);
