import mongoose from 'mongoose';
import { tenantPlugin } from '../tenant-plugin.js';

const { ObjectId } = mongoose.Schema.Types;

// Append-only walk-through record. Never edited: a new inspection is a new row.
const schema = new mongoose.Schema({
  roomId: { type: ObjectId, required: true },
  byMembershipId: { type: ObjectId, required: true },
  checked: { type: [String], default: [] },
  total: { type: Number, required: true },
  result: { type: String, enum: ['READY', 'NEEDS_ATTENTION'], required: true },
  note: { type: String, maxlength: 300, default: '' },
}, { timestamps: { createdAt: true, updatedAt: false } });

schema.plugin(tenantPlugin);
schema.index({ institutionId: 1, roomId: 1, createdAt: -1 });

export const RoomInspection = mongoose.models.RoomInspection || mongoose.model('RoomInspection', schema);
