import mongoose from 'mongoose';
import { tenantPlugin } from '../tenant-plugin.js';

// A message from the school to a group of guardians. Always visible in the guardian app; optionally also
// queued as SMS (NotificationJob kind NOTICE) for guardians who opted in.
const schema = new mongoose.Schema({
  title: { type: String, required: true, trim: true, maxlength: 120 },
  body: { type: String, required: true, trim: true, maxlength: 500 },
  audience: {
    kind: { type: String, enum: ['ALL', 'GRADE', 'SECTION'], required: true },
    gradeLevelId: { type: mongoose.Schema.Types.ObjectId, ref: 'GradeLevel' },
    sectionId: { type: mongoose.Schema.Types.ObjectId, ref: 'Section' },
  },
  sendSms: { type: Boolean, default: false },
  smsTemplate: { type: String, trim: true, maxlength: 500 }, // the wording used for the SMS when it was customised
  studentCount: { type: Number, default: 0 },
  recipientCount: { type: Number, default: 0 }, // SMS jobs queued
  segmentsTotal: { type: Number, default: 0 },
  // One per composed form; the unique index makes a double submit create the notice once.
  nonce: { type: String, required: true },
  createdByMembershipId: { type: mongoose.Schema.Types.ObjectId, ref: 'Membership', required: true },
}, { timestamps: true });

schema.plugin(tenantPlugin);
schema.index({ institutionId: 1, nonce: 1 }, { unique: true });
schema.index({ institutionId: 1, createdAt: -1 });

export const Notice = mongoose.models.Notice || mongoose.model('Notice', schema);
