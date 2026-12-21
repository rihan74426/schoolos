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
  // Room for this one period. Empty means the section's home room. Two periods may share a room at the same time only as a joint class.
  roomId: { type: mongoose.Schema.Types.ObjectId, ref: 'Room' },
  // Joint class: one teacher, one subject, several sections at the same time (common in madrasas). Always stored explicitly.
  joint: { type: Boolean, default: false },
}, { timestamps: true });

schema.plugin(tenantPlugin);
// A section has one subject per weekday+period.
schema.index({ institutionId: 1, sectionId: 1, weekday: 1, period: 1 }, { unique: true });
// A teacher cannot be in two sections at the same time, except joint classes (the service checks those).
schema.index(
  { institutionId: 1, academicYearId: 1, teacherMembershipId: 1, weekday: 1, period: 1 },
  { unique: true, partialFilterExpression: { teacherMembershipId: { $type: 'objectId' }, joint: false } },
);

// A room hosts one explicit period at a time. Joint classes are checked in the service; rooms implied by a home room are checked there too.
schema.index(
  { institutionId: 1, academicYearId: 1, roomId: 1, weekday: 1, period: 1 },
  { unique: true, partialFilterExpression: { roomId: { $type: 'objectId' }, joint: false } },
);

export const TimetableSlot = mongoose.models.TimetableSlot || mongoose.model('TimetableSlot', schema);
