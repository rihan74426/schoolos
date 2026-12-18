import mongoose from 'mongoose';
import { tenantPlugin } from '../tenant-plugin.js';

const { ObjectId } = mongoose.Schema.Types;

// A physical room. Separate from Section (an academic group). `lastInspection` is a snapshot of the newest RoomInspection.
const schema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 60 },
  nameKey: { type: String, required: true }, // lower-case name, for the one-name-per-school rule
  number: { type: String, trim: true, maxlength: 20, default: '' },
  building: { type: String, trim: true, maxlength: 60, default: '' },
  floor: { type: String, trim: true, maxlength: 20, default: '' },
  capacity: { type: Number, required: true, min: 1, max: 1000 },
  rows: { type: Number, min: 1, max: 60 },
  columns: { type: Number, min: 1, max: 60 },
  facilities: { type: [String], enum: ['BOARD', 'PROJECTOR', 'FANS', 'LIGHTS', 'POWER', 'WATER'], default: [] },
  caretakerMembershipId: ObjectId,
  active: { type: Boolean, default: true },
  status: { type: String, enum: ['NOT_CHECKED', 'READY', 'NEEDS_ATTENTION'], default: 'NOT_CHECKED' },
  lastInspection: { at: Date, byMembershipId: ObjectId, checked: Number, total: Number },
  version: { type: Number, default: 0 },
}, { timestamps: true });

schema.plugin(tenantPlugin);
schema.index({ institutionId: 1, nameKey: 1 }, { unique: true });

export const Room = mongoose.models.Room || mongoose.model('Room', schema);
