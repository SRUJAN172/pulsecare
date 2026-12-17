import mongoose from 'mongoose';

const adherenceRecordSchema = new mongoose.Schema(
  {
    patientId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    medicationId: { type: mongoose.Schema.Types.ObjectId, ref: 'Medication', required: true },
    reminderId: { type: mongoose.Schema.Types.ObjectId, ref: 'Reminder' },
    status: { type: String, enum: ['taken', 'skipped', 'missed'], required: true },
    slotTime: String,
    scheduledFor: { type: Date, required: true },
    respondedAt: Date,
    latencyMins: Number,
    timeOfDay: { type: String, enum: ['morning', 'afternoon', 'evening', 'night'] },
    skipReason: String,
    source: String,
  },
  { timestamps: true }
);

adherenceRecordSchema.index({ patientId: 1, scheduledFor: -1 });

export default mongoose.model('AdherenceRecord', adherenceRecordSchema);
