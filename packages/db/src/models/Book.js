import mongoose from 'mongoose';
import { tenantPlugin } from '../tenant-plugin.js';

const schema = new mongoose.Schema({
  gradeLevelId: { type: mongoose.Schema.Types.ObjectId, ref: 'GradeLevel', required: true },
  subjectId: { type: mongoose.Schema.Types.ObjectId, ref: 'Subject', required: true },
  title: { type: String, required: true, trim: true },
  author: { type: String, trim: true },
}, { timestamps: true });

schema.plugin(tenantPlugin);
schema.index({ institutionId: 1, gradeLevelId: 1, subjectId: 1, title: 1 }, { unique: true });

export const Book = mongoose.models.Book || mongoose.model('Book', schema);
