import mongoose from 'mongoose';
import { tenantPlugin } from '../tenant-plugin.js';

// A reusable exam question, banked from an APPROVED paper only (so it has been reviewed).
// `hash` (kind + normalised text + options) makes banking idempotent: the same question is stored once per class and subject.
const schema = new mongoose.Schema({
  gradeLevelId: { type: mongoose.Schema.Types.ObjectId, ref: 'GradeLevel', required: true },
  subjectId: { type: mongoose.Schema.Types.ObjectId, ref: 'Subject', required: true },
  lang: { type: String, enum: ['bn', 'en', 'ar'], required: true },
  kind: { type: String, enum: ['MCQ', 'FILL', 'TRUE_FALSE', 'SHORT', 'LONG', 'CREATIVE', 'ORAL', 'BOX'], required: true },
  item: { type: mongoose.Schema.Types.Mixed, required: true }, // validated by core paperItemSchema
  hash: { type: String, required: true },
  status: { type: String, enum: ['ACTIVE', 'ARCHIVED'], default: 'ACTIVE' },
  sourcePaperId: { type: mongoose.Schema.Types.ObjectId, ref: 'Paper' },
  addedByMembershipId: { type: mongoose.Schema.Types.ObjectId, ref: 'Membership', required: true },
}, { timestamps: true });

schema.plugin(tenantPlugin);
schema.index({ institutionId: 1, gradeLevelId: 1, subjectId: 1, kind: 1, hash: 1 }, { unique: true });
schema.index({ institutionId: 1, gradeLevelId: 1, subjectId: 1, status: 1, kind: 1 });

export const Question = mongoose.models.Question || mongoose.model('Question', schema);
