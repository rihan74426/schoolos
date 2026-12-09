import mongoose from 'mongoose';
import { tenantPlugin } from '../tenant-plugin.js';

// Fixed-window counters for public endpoints. `bucket` names the limit (for example `apply:ip:<hash>`), `windowStart` is the
// window's start in whole seconds. Rows expire on their own (TTL), so nothing here grows forever.
const schema = new mongoose.Schema({
  bucket: { type: String, required: true, maxlength: 120 },
  windowStart: { type: Number, required: true },
  n: { type: Number, default: 0 },
  expiresAt: { type: Date, required: true },
});

schema.plugin(tenantPlugin);
schema.index({ institutionId: 1, bucket: 1, windowStart: 1 }, { unique: true });
schema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const RateLimit = mongoose.models.RateLimit || mongoose.model('RateLimit', schema);
