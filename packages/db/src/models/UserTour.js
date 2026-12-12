import mongoose from 'mongoose';
import { tenantPlugin } from '../tenant-plugin.js';

// Where one staff member is in the product tour. Holds a step number and a status, nothing about school data.
const schema = new mongoose.Schema({
  membershipId: { type: mongoose.Schema.Types.ObjectId, required: true },
  tour: { type: String, enum: ['STAFF'], default: 'STAFF' },
  version: { type: Number, required: true },
  status: { type: String, enum: ['IN_PROGRESS', 'COMPLETED', 'SKIPPED'], required: true },
  step: { type: Number, default: 0, min: 0, max: 20 },
}, { timestamps: true });

schema.plugin(tenantPlugin);
schema.index({ institutionId: 1, membershipId: 1, tour: 1 }, { unique: true });

export const UserTour = mongoose.models.UserTour || mongoose.model('UserTour', schema);
