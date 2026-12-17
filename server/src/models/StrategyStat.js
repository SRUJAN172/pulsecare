import mongoose from 'mongoose';

// Thompson-sampling state: one Beta(alpha, beta) per reminder strategy, per patient-medication-slot.
const armSchema = new mongoose.Schema(
  { armId: String, alpha: { type: Number, default: 1 }, beta: { type: Number, default: 1 }, pulls: { type: Number, default: 0 } },
  { _id: false }
);

const strategyStatSchema = new mongoose.Schema(
  {
    patientId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    medicationId: { type: mongoose.Schema.Types.ObjectId, ref: 'Medication', required: true },
    slotTime: { type: String, required: true },
    arms: [armSchema],
  },
  { timestamps: true }
);

strategyStatSchema.index({ medicationId: 1, slotTime: 1 }, { unique: true });

export default mongoose.model('StrategyStat', strategyStatSchema);
