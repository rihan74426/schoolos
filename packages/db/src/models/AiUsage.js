import mongoose from 'mongoose';
import { tenantPlugin } from '../tenant-plugin.js';

// One row per school per month. Requests are reserved with a guarded $inc before the provider is called.
const schema = new mongoose.Schema({
  period: { type: String, required: true, match: /^\d{4}-\d{2}$/ },
  requests: { type: Number, default: 0, min: 0 },
  costMicros: { type: Number, default: 0, min: 0 },
}, { timestamps: true });

schema.plugin(tenantPlugin);
schema.index({ institutionId: 1, period: 1 }, { unique: true });

export const AiUsage = mongoose.models.AiUsage || mongoose.model('AiUsage', schema);
