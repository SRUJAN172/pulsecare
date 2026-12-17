import mongoose from 'mongoose';

const medicationSchema = new mongoose.Schema(
  {
    patientId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    doctorId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    name: { type: String, required: true },
    dosage: { type: String, default: '' },
    frequency: { type: String, default: '' },
    scheduledTimes: [String], // "HH:mm"
    daysOfWeek: [Number], // empty = every day; 0 = Sunday (for weekly medicines)
    mealRelation: { type: String, enum: ['before_food', 'with_food', 'after_food', 'any'], default: 'any' },
    // Clinical safety boundary: the adaptive engine may only move a reminder inside this window.
    allowedWindow: {
      beforeMins: { type: Number, default: 30 },
      afterMins: { type: Number, default: 60 },
    },
    criticalTiming: { type: Boolean, default: false },
    instructions: { type: String, default: '' },
    simplifiedInstructions: { type: String, default: '' },
    startDate: { type: Date, default: Date.now },
    endDate: Date,
    status: { type: String, enum: ['active', 'paused', 'completed'], default: 'active' },
    source: { type: String, enum: ['doctor', 'patient_upload'], default: 'doctor' },
    verifiedByDoctor: { type: Boolean, default: true },
    stock: {
      quantity: { type: Number, default: 30 },
      perDose: { type: Number, default: 1 },
    },
  },
  { timestamps: true }
);

medicationSchema.index({ patientId: 1, status: 1 });

export default mongoose.model('Medication', medicationSchema);
