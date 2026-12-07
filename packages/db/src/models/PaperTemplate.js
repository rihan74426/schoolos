import mongoose from 'mongoose';
import { tenantPlugin } from '../tenant-plugin.js';

// The school's standard paper structure (language, layout, time, full marks, sections with kinds and marks, no questions).
// `structure` is validated by core `paperContentSchema` (items always empty) before every write.
const schema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 120 },
  structure: { type: mongoose.Schema.Types.Mixed, required: true },
  status: { type: String, enum: ['ACTIVE', 'ARCHIVED'], default: 'ACTIVE' },
  createdByMembershipId: { type: mongoose.Schema.Types.ObjectId, ref: 'Membership', required: true },
}, { timestamps: true });

schema.plugin(tenantPlugin);
// One active template per name (case-insensitive) in a school.
schema.index({ institutionId: 1, name: 1 }, { unique: true, partialFilterExpression: { status: 'ACTIVE' }, collation: { locale: 'en', strength: 2 } });

export const PaperTemplate = mongoose.models.PaperTemplate || mongoose.model('PaperTemplate', schema);
