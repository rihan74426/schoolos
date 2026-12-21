import mongoose from 'mongoose';
import { tenantPlugin } from '../tenant-plugin.js';

// What a staff member says about taking on extra tasks. Declared by the person, never guessed from being online.
// One row per membership. `until` (school day) ends AWAY or LIMITED automatically: an expired row counts as available.
const schema = new mongoose.Schema({
  membershipId: { type: mongoose.Schema.Types.ObjectId, required: true },
  state: { type: String, enum: ['AVAILABLE', 'LIMITED', 'AWAY'], required: true },
  until: { type: String, match: /^\d{4}-\d{2}-\d{2}$/ },
  note: { type: String, trim: true, maxlength: 120, default: '' },
  version: { type: Number, default: 0 },
}, { timestamps: true });

schema.plugin(tenantPlugin);
schema.index({ institutionId: 1, membershipId: 1 }, { unique: true });

export const StaffAvailability = mongoose.models.StaffAvailability || mongoose.model('StaffAvailability', schema);
