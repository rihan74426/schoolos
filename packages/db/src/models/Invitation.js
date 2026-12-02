import mongoose from 'mongoose';
import { tenantPlugin } from '../tenant-plugin.js';

// Single-use, expiring join link. Only the SHA-256 hash of the token is stored;
// the raw token exists once, in the link shown to the inviter.
const schema = new mongoose.Schema({
  tokenHash: { type: String, required: true, match: /^[a-f0-9]{64}$/ },
  role: {
    type: String, required: true,
    enum: ['ADMIN', 'PRINCIPAL', 'VICE_PRINCIPAL', 'ACADEMIC_COORDINATOR', 'TEACHER', 'ACCOUNTS', 'GUARDIAN'],
  },
  // GUARDIAN links name the one guardian record the accepter becomes; a generic role link could not prove which child they may see.
  guardianId: { type: mongoose.Schema.Types.ObjectId, ref: 'Guardian' },
  inviteeNote: { type: String, trim: true, maxlength: 80 },
  status: { type: String, enum: ['PENDING', 'ACCEPTED', 'REVOKED'], default: 'PENDING' },
  expiresAt: { type: Date, required: true },
  createdByMembershipId: { type: mongoose.Schema.Types.ObjectId, ref: 'Membership', required: true },
  acceptedByClerkUserId: String,
  acceptedAt: Date,
}, { timestamps: true });

schema.pre('validate', function () {
  if ((this.role === 'GUARDIAN') !== Boolean(this.guardianId)) this.invalidate('guardianId', 'guardianId is required for, and only for, GUARDIAN invitations');
});

schema.plugin(tenantPlugin, { allowTokenHashLookup: true });
schema.index({ tokenHash: 1 }, { unique: true });
schema.index({ institutionId: 1, status: 1, expiresAt: 1 });

export const Invitation = mongoose.models.Invitation || mongoose.model('Invitation', schema);
