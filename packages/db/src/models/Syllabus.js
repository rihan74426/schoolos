import mongoose from 'mongoose';
import { tenantPlugin } from '../tenant-plugin.js';

const chapterSchema = new mongoose.Schema({
  title: { type: String, required: true, trim: true },
  periods: { type: Number, required: true, min: 1 },
  marks: { type: Number, min: 0 },
}, { _id: false });

// One syllabus per academic year, class and subject. The weekly plan is computed from it, never stored.
const schema = new mongoose.Schema({
  academicYearId: { type: mongoose.Schema.Types.ObjectId, ref: 'AcademicYear', required: true },
  gradeLevelId: { type: mongoose.Schema.Types.ObjectId, ref: 'GradeLevel', required: true },
  subjectId: { type: mongoose.Schema.Types.ObjectId, ref: 'Subject', required: true },
  bookId: { type: mongoose.Schema.Types.ObjectId, ref: 'Book' },
  startsOn: { type: String, required: true },
  endsOn: { type: String, required: true },
  periodsPerWeek: { type: Number, required: true, min: 1 },
  totalMarks: Number,
  nonTeachingWeeks: { type: Number, default: 0, min: 0 },
  chapters: { type: [chapterSchema], default: [] },
}, { timestamps: true });

schema.plugin(tenantPlugin);
schema.index({ institutionId: 1, academicYearId: 1, gradeLevelId: 1, subjectId: 1 }, { unique: true });

export const Syllabus = mongoose.models.Syllabus || mongoose.model('Syllabus', schema);
