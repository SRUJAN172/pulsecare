import mongoose from 'mongoose';

const reminderSchema = new mongoose.Schema(
  {
    patientId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    medicationId: { type: mongoose.Schema.Types.ObjectId, ref: 'Medication', required: true },
    doseDate: { type: String, required: true }, // YYYY-MM-DD
    slotTime: { type: String, required: true }, // prescribed HH:mm
    scheduledFor: { type: Date, required: true }, // prescribed time
    sendAt: { type: Date, required: true }, // adaptive send time (inside allowed window)
    windowEnd: { type: Date, required: true },
    armId: String,
    tone: String,
    status: {
      type: String,
      enum: ['pending', 'sent', 'taken', 'skipped', 'missed', 'expired'],
      default: 'pending',
    },
    sentAt: Date,
    respondedAt: Date,
    latencyMins: Number,
    followUpAt: Date,
    followUpSent: { type: Boolean, default: false },
    snoozeCount: { type: Number, default: 0 },
    messageText: String,
    language: String,
    aiGenerated: Boolean,
    channels: [String],
    responseSource: { type: String, enum: ['app', 'whatsapp', 'sms', 'caregiver', 'system', ''], default: '' },
    skipReason: String,
  },
  { timestamps: true }
);

reminderSchema.index({ medicationId: 1, doseDate: 1, slotTime: 1 }, { unique: true });
reminderSchema.index({ status: 1, sendAt: 1 });
reminderSchema.index({ patientId: 1, doseDate: 1 });

export default mongoose.model('Reminder', reminderSchema);
