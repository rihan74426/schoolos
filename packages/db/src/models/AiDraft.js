import mongoose from 'mongoose';
import { tenantPlugin } from '../tenant-plugin.js';

// An AI suggestion waiting for a human. Nothing here is live: approving it runs the normal service.
const schema = new mongoose.Schema({
  kind: { type: String, enum: ['SYLLABUS'], required: true },
  status: { type: String, enum: ['DRAFT', 'APPROVED', 'REJECTED'], default: 'DRAFT' },
  gradeLevelId: { type: mongoose.Schema.Types.ObjectId, required: true },
  subjectId: { type: mongoose.Schema.Types.ObjectId, required: true },
  bookId: { type: mongoose.Schema.Types.ObjectId },
  chapters: { type: [new mongoose.Schema({ title: String, periods: Number }, { _id: false })], default: [] },
  provider: { type: String, required: true },
  model: { type: String, required: true },
  costMicros: { type: Number, default: 0, min: 0 }, // millionths of a US dollar
  createdByMembershipId: { type: mongoose.Schema.Types.ObjectId, required: true },
  decidedByMembershipId: mongoose.Schema.Types.ObjectId,
  decidedAt: Date,
}, { timestamps: true });

schema.plugin(tenantPlugin);
schema.index({ institutionId: 1, status: 1, createdAt: -1 });

export const AiDraft = mongoose.models.AiDraft || mongoose.model('AiDraft', schema);
