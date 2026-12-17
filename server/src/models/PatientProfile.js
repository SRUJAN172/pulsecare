import mongoose from 'mongoose';

const patientProfileSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
    age: Number,
    gender: { type: String, enum: ['male', 'female', 'other', ''], default: '' },
    // Diagnoses are optional and are never sent to the AI unless the patient opts in.
    conditions: [String],
    emergencyContact: { name: String, phone: String, relation: String },
    preferredLanguage: { type: String, enum: ['en', 'hi', 'te'], default: 'en' },
    reminderStyle: { type: String, enum: ['gentle', 'motivational', 'direct'], default: 'gentle' },
    routine: {
      wake: { type: String, default: '06:30' },
      breakfast: { type: String, default: '08:00' },
      lunch: { type: String, default: '13:30' },
      dinner: { type: String, default: '20:30' },
      sleep: { type: String, default: '22:30' },
    },
    channels: {
      inApp: { type: Boolean, default: true },
      whatsapp: { type: Boolean, default: false },
      sms: { type: Boolean, default: false },
    },
    whatsappPhone: { type: String, default: '' },
    doctorId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    hospitalId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    department: { type: String, default: 'Internal Medicine' },
    consent: {
      shareAdherenceWithDoctor: { type: Boolean, default: true },
      shareVitalsWithDoctor: { type: Boolean, default: true },
      allowAIPersonalization: { type: Boolean, default: true },
      includeConditionsInAI: { type: Boolean, default: false },
    },
  },
  { timestamps: true }
);

patientProfileSchema.index({ doctorId: 1 });
patientProfileSchema.index({ hospitalId: 1 });
patientProfileSchema.index({ whatsappPhone: 1 });

export default mongoose.model('PatientProfile', patientProfileSchema);
