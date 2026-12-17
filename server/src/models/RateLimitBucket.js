import mongoose from 'mongoose';

// Short-lived, hashed counters let replicas share fixed-window request limits without retaining IPs.
const rateLimitBucketSchema = new mongoose.Schema(
  {
    _id: { type: String, required: true },
    count: { type: Number, required: true },
    expiresAt: { type: Date, required: true },
  },
  { versionKey: false }
);

rateLimitBucketSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export default mongoose.model('RateLimitBucket', rateLimitBucketSchema);
