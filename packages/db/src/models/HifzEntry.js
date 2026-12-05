import mongoose from 'mongoose';
import { tenantPlugin } from '../tenant-plugin.js';

// One line of a hifz register: what a student recited on a day. Pages are counted within a para (1-30).
// SABAQ = new lesson, SABQI = recent revision, MANZIL = older revision. Progress is derived from SABAQ rows.
const schema = new mongoose.Schema({
  studentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Student', required: true },
  sectionId: { type: mongoose.Schema.Types.ObjectId, ref: 'Section' }, // the student's section when recorded
  date: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
  kind: { type: String, enum: ['SABAQ', 'SABQI', 'MANZIL'], required: true },
  para: { type: Number, required: true, min: 1, max: 30 },
  fromPage: { type: Number, required: true, min: 1 },
  toPage: { type: Number, required: true, min: 1 },
  mistakes: { type: Number, min: 0 },
  rating: { type: String, enum: ['EXCELLENT', 'GOOD', 'FAIR', 'WEAK'] },
  note: { type: String, trim: true, maxlength: 300 },
  recordedByMembershipId: { type: mongoose.Schema.Types.ObjectId, ref: 'Membership', required: true },
}, { timestamps: true });

schema.plugin(tenantPlugin);
// A double tap or retry cannot write the same recitation twice.
schema.index({ institutionId: 1, studentId: 1, date: 1, kind: 1, para: 1, fromPage: 1, toPage: 1 }, { unique: true });
schema.index({ institutionId: 1, studentId: 1, kind: 1, date: -1 });

export const HifzEntry = mongoose.models.HifzEntry || mongoose.model('HifzEntry', schema);
