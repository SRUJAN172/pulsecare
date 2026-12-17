import mongoose from 'mongoose';

const healthcareTaskSchema = new mongoose.Schema(
  {
    patientId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    doctorId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    type: { type: String, enum: ['lab_test', 'vitals', 'follow_up', 'other'], default: 'other' },
    title: String,
    description: String,
    dueDate: Date,
    priority: { type: String, enum: ['low', 'medium', 'high'], default: 'medium' },
    status: { type: String, enum: ['pending', 'done'], default: 'pending' },
  },
  { timestamps: true }
);

export default mongoose.model('HealthcareTask', healthcareTaskSchema);
