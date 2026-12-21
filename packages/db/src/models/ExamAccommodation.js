import mongoose from 'mongoose';
import { tenantPlugin } from '../tenant-plugin.js';

const { ObjectId } = mongoose.Schema.Types;

// A need recorded for one candidate in one exam (front row, extra time, scribe, near the door). One row per kind.
const schema = new mongoose.Schema({
  examId: { type: ObjectId, required: true },
  studentId: { type: ObjectId, required: true },
  kind: { type: String, required: true, enum: ['FRONT_ROW', 'EXTRA_TIME', 'SCRIBE', 'NEAR_DOOR'] },
  note: { type: String, trim: true, maxlength: 200 },
}, { timestamps: true });

schema.plugin(tenantPlugin);
schema.index({ institutionId: 1, examId: 1, studentId: 1, kind: 1 }, { unique: true });

export const ExamAccommodation = mongoose.models.ExamAccommodation || mongoose.model('ExamAccommodation', schema);
