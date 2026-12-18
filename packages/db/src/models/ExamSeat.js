import mongoose from 'mongoose';
import { tenantPlugin } from '../tenant-plugin.js';

const { ObjectId } = mongoose.Schema.Types;

// One candidate's seat for a whole exam (same seat for every paper). Row and column are 1-based.
const schema = new mongoose.Schema({
  examId: { type: ObjectId, required: true },
  roomId: { type: ObjectId, required: true },
  studentId: { type: ObjectId, required: true },
  row: { type: Number, required: true, min: 1, max: 60 },
  column: { type: Number, required: true, min: 1, max: 60 },
}, { timestamps: true });

schema.plugin(tenantPlugin);
schema.index({ institutionId: 1, examId: 1, roomId: 1, row: 1, column: 1 }, { unique: true }); // one candidate per seat
schema.index({ institutionId: 1, examId: 1, studentId: 1 }, { unique: true }); // one seat per candidate

export const ExamSeat = mongoose.models.ExamSeat || mongoose.model('ExamSeat', schema);
