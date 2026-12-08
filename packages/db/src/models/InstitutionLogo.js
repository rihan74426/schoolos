import mongoose from 'mongoose';
import { tenantPlugin } from '../tenant-plugin.js';

// One logo per institution. Public branding, but still tenant-scoped. Bytes are validated PNG/JPEG (see
// inspectLogo in core), never returned by default, and can move to private file storage later without
// changing callers (they go through server/logo.ts).
const schema = new mongoose.Schema({
  contentType: { type: String, enum: ['image/png', 'image/jpeg'], required: true },
  bytes: { type: Buffer, required: true, select: false },
  sha256: { type: String, required: true },
  width: { type: Number, required: true },
  height: { type: Number, required: true },
  size: { type: Number, required: true },
  updatedByMembershipId: { type: mongoose.Schema.Types.ObjectId, ref: 'Membership' },
}, { timestamps: true });

schema.plugin(tenantPlugin);
// One logo per school: make the plugin's institutionId index unique (a second index on the same key conflicts).
schema.path('institutionId').index({ unique: true });

export const InstitutionLogo = mongoose.models.InstitutionLogo || mongoose.model('InstitutionLogo', schema);
