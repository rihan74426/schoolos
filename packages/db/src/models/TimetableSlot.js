import mongoose from 'mongoose';
import { tenantPlugin } from '../tenant-plugin.js';

// One period of one section's week. Weekday 0=Sun..6=Sat, period 1-based. The teacher is optional, and when
// set must hold an ACTIVE TeachingAssignment for that section and subject (checked in the service).
const schema = new mongoose.Schema({
  academicYearId: { type: mongoose.Schema.Types.ObjectId, ref: 'AcademicYear', required: true },
  sectionId: { type: mongoose.Schema.Types.ObjectId, ref: 'Section', required: true },
  weekday: { type: Number, required: true, min: 0, max: 6 },
  period: { type: Number, required: true, min: 1, max: 12 },
  subjectId: { type: mongoose.Schema.Types.ObjectId, ref: 'Subject', required: true },
  teacherMembershipId: { type: mongoose.Schema.Types.ObjectId, ref: 'Membership' },
}, { timestamps: true });

schema.plugin(tenantPlugin);
// A section has one subject per weekday+period.
schema.index({ institutionId: 1, sectionId: 1, weekday: 1, period: 1 }, { unique: true });
// A teacher cannot be in two sections at the same time.
schema.index(
  { institutionId: 1, academicYearId: 1, teacherMembershipId: 1, weekday: 1, period: 1 },
  { unique: true, partialFilterExpression: { teacherMembershipId: { $type: 'objectId' } } },
);

export const TimetableSlot = mongoose.models.TimetableSlot || mongoose.model('TimetableSlot', schema);
