import mongoose from 'mongoose';

const vitalLogSchema = new mongoose.Schema(
  {
    patientId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    type: { type: String, enum: ['blood_sugar', 'blood_pressure'], required: true },
    value: { type: Number, required: true }, // sugar mg/dL or systolic
    value2: Number, // diastolic
    context: { type: String, default: '' }, // fasting / post_meal
    takenAt: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

vitalLogSchema.index({ patientId: 1, takenAt: -1 });

export default mongoose.model('VitalLog', vitalLogSchema);
