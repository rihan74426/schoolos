import mongoose from 'mongoose';
import { tenantPlugin } from '../tenant-plugin.js';

const { ObjectId } = mongoose.Schema.Types;

// One row per student per exam: the serial printed on the admit card and how many times it was printed.
// A reprint keeps the serial and raises issueCount, so a card can be told apart from a copy.
const schema = new mongoose.Schema({
  examId: { type: ObjectId, required: true },
  studentId: { type: ObjectId, required: true },
  serial: { type: String, required: true },
  issueCount: { type: Number, required: true, default: 1, min: 1 },
  firstIssuedAt: { type: Date, required: true },
  lastIssuedAt: { type: Date, required: true },
}, { timestamps: true });

schema.plugin(tenantPlugin);
schema.index({ institutionId: 1, examId: 1, studentId: 1 }, { unique: true });
schema.index({ institutionId: 1, serial: 1 }, { unique: true });

export const AdmitCardIssue = mongoose.models.AdmitCardIssue || mongoose.model('AdmitCardIssue', schema);
