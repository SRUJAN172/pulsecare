import mongoose from 'mongoose';

// A patient-granted, revocable link between a patient and a family caregiver.
const caregiverLinkSchema = new mongoose.Schema(
  {
    caregiverId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    patientId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    relation: { type: String, default: 'Family' },
    status: { type: String, enum: ['active', 'revoked'], default: 'active' },
    permissions: {
      viewMedications: { type: Boolean, default: true },
      receiveAlerts: { type: Boolean, default: true },
      confirmDoses: { type: Boolean, default: true },
    },
  },
  { timestamps: true }
);

caregiverLinkSchema.index({ caregiverId: 1, patientId: 1 }, { unique: true });

export default mongoose.model('CaregiverLink', caregiverLinkSchema);
