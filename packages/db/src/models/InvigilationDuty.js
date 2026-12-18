import mongoose from 'mongoose';
import { tenantPlugin } from '../tenant-plugin.js';

const { ObjectId } = mongoose.Schema.Types;

// One person watching one room for one timed slot of an exam. Several people may share a room and slot.
const schema = new mongoose.Schema({
  examId: { type: ObjectId, required: true },
  roomId: { type: ObjectId, required: true },
  membershipId: { type: ObjectId, required: true },
  date: { type: String, required: true },
  startTime: { type: String, required: true },
  endTime: { type: String, required: true },
}, { timestamps: true });

schema.plugin(tenantPlugin);
schema.index({ institutionId: 1, examId: 1, roomId: 1, date: 1, startTime: 1, membershipId: 1 }, { unique: true }); // no double entry
schema.index({ institutionId: 1, membershipId: 1, date: 1 });

export const InvigilationDuty = mongoose.models.InvigilationDuty || mongoose.model('InvigilationDuty', schema);
