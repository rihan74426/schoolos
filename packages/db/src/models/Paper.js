import mongoose from 'mongoose';
import { tenantPlugin } from '../tenant-plugin.js';

// An exam question paper. `content` is validated by core `paperContentSchema` before every write (header, sections, questions).
// DRAFT is editable; REVIEW waits for a coordinator; APPROVED is frozen (reopening needs a reason and is audited).
// Contains unreleased exam questions: only the writer and any-subject roles may read it.
const schema = new mongoose.Schema({
  gradeLevelId: { type: mongoose.Schema.Types.ObjectId, ref: 'GradeLevel', required: true },
  subjectId: { type: mongoose.Schema.Types.ObjectId, ref: 'Subject', required: true },
  examId: { type: mongoose.Schema.Types.ObjectId, ref: 'Exam' },
  content: { type: mongoose.Schema.Types.Mixed, required: true },
  status: { type: String, enum: ['DRAFT', 'REVIEW', 'APPROVED'], default: 'DRAFT' },
  version: { type: Number, default: 1 },
  createdByMembershipId: { type: mongoose.Schema.Types.ObjectId, ref: 'Membership', required: true },
  submittedAt: Date,
  approvedByMembershipId: { type: mongoose.Schema.Types.ObjectId, ref: 'Membership' },
  approvedAt: Date,
  approvedHash: String, // sha256 of the content at approval; printing re-checks it
  returnReason: { type: String, trim: true, maxlength: 300 },
}, { timestamps: true });

schema.plugin(tenantPlugin);
schema.index({ institutionId: 1, gradeLevelId: 1, subjectId: 1, status: 1 });
schema.index({ institutionId: 1, createdByMembershipId: 1, updatedAt: -1 });

export const Paper = mongoose.models.Paper || mongoose.model('Paper', schema);
