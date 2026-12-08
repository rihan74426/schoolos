import mongoose from 'mongoose';
import { tenantPlugin } from '../tenant-plugin.js';

// Metadata for a private object-storage file. The bytes live in the bucket under `key`
// (always `<institutionId>/<random>`); the key is never taken from a client.
const schema = new mongoose.Schema({
  key: { type: String, required: true },
  purpose: { type: String, enum: ['ADMISSION_DOC', 'STUDENT_PHOTO', 'GENERAL'], required: true },
  entityType: { type: String, maxlength: 40 },
  entityId: { type: String, maxlength: 64 },
  originalName: { type: String, required: true, maxlength: 200 },
  contentType: { type: String, enum: ['application/pdf', 'image/png', 'image/jpeg'], required: true },
  sizeBytes: { type: Number, required: true, min: 1 },
  sha256: { type: String, required: true },
  status: { type: String, enum: ['ACTIVE', 'DELETED'], default: 'ACTIVE' },
  uploadedByMembershipId: { type: mongoose.Schema.Types.ObjectId, ref: 'Membership', required: true },
  deletedAt: Date,
}, { timestamps: true });

schema.plugin(tenantPlugin);
schema.index({ institutionId: 1, key: 1 }, { unique: true });
schema.index({ institutionId: 1, entityType: 1, entityId: 1, status: 1 });

export const StoredFile = mongoose.models.StoredFile || mongoose.model('StoredFile', schema);
