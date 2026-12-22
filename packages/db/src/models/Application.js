import mongoose from 'mongoose';
import { tenantPlugin } from '../tenant-plugin.js';

// An admission application entered by staff. No documents or photos are stored (no private file storage yet).
// Converting an ACCEPTED application creates a Student (+ guardian link, optional enrollment) through createStudent.
const guardianSchema = new mongoose.Schema({
  fullName: { type: String, required: true, trim: true },
  phone: { type: String, required: true, trim: true },
  relationship: { type: String, trim: true, default: 'Guardian' },
  email: { type: String, trim: true, lowercase: true },
}, { _id: false });

const schema = new mongoose.Schema({
  academicYearId: { type: mongoose.Schema.Types.ObjectId, ref: 'AcademicYear', required: true },
  gradeLevelId: { type: mongoose.Schema.Types.ObjectId, ref: 'GradeLevel', required: true }, // class applied for
  firstName: { type: String, required: true, trim: true },
  lastName: { type: String, trim: true, default: '' },
  nameKey: { type: String, required: true }, // normalised name, for the duplicate guard
  dateOfBirth: Date,
  gender: { type: String, enum: ['MALE', 'FEMALE'] },
  guardian: { type: guardianSchema, required: true },
  note: { type: String, trim: true, maxlength: 500 },
  status: { type: String, enum: ['APPLIED', 'SHORTLISTED', 'ACCEPTED', 'REJECTED', 'WITHDRAWN', 'ENROLLED'], default: 'APPLIED' },
  decisionReason: { type: String, trim: true, maxlength: 300 },
  decidedByMembershipId: { type: mongoose.Schema.Types.ObjectId, ref: 'Membership' },
  decidedAt: Date,
  studentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Student' }, // set when converted
  convertLock: Date, // held while a conversion is running; a stale lock (5 min) can be retaken
  source: { type: String, enum: ['STAFF', 'PUBLIC'], default: 'STAFF' },
  consentAt: Date, // public form: when the guardian ticked consent
  createdByMembershipId: { type: mongoose.Schema.Types.ObjectId, ref: 'Membership' },
}, { timestamps: true });

schema.plugin(tenantPlugin);
// The same child cannot be live twice for one class and year (rejected or withdrawn applications may be re-entered).
schema.index(
  { institutionId: 1, academicYearId: 1, gradeLevelId: 1, nameKey: 1, 'guardian.phone': 1 },
  { unique: true, partialFilterExpression: { status: { $in: ['APPLIED', 'SHORTLISTED', 'ACCEPTED', 'ENROLLED'] } } },
);
schema.index({ institutionId: 1, status: 1, createdAt: -1 });

export const Application = mongoose.models.Application || mongoose.model('Application', schema);
