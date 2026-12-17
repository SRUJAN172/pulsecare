import mongoose from 'mongoose';

// Escalation ladder: level 1 = patient check-in, 2 = caregiver, 3 = care team (doctor + hospital)
const alertSchema = new mongoose.Schema(
  {
    patientId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    doctorId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    hospitalId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    level: { type: Number, enum: [1, 2, 3], required: true },
    reason: String,
    severity: { type: String, enum: ['low', 'medium', 'high', 'critical'], default: 'medium' },
    missCount: { type: Number, default: 0 },
    riskScore: Number,
    aiSummary: String,
    aiGenerated: Boolean,
    medicationIds: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Medication' }],
    status: { type: String, enum: ['open', 'reviewed', 'contacted', 'resolved'], default: 'open' },
    notes: [{ by: String, role: String, text: String, at: { type: Date, default: Date.now } }],
  },
  { timestamps: true }
);

alertSchema.index({ patientId: 1, level: 1, status: 1 });

export default mongoose.model('Alert', alertSchema);
