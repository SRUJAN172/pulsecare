import mongoose from 'mongoose';

// A single renewable lease prevents every API replica from running the same cron work.
const schedulerLeaseSchema = new mongoose.Schema(
  {
    _id: { type: String, required: true },
    owner: { type: String, required: true },
    expiresAt: { type: Date, required: true },
  },
  { timestamps: true, versionKey: false }
);

schedulerLeaseSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export default mongoose.model('SchedulerLease', schedulerLeaseSchema);
