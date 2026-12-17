import mongoose from 'mongoose';

const doctorProfileSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
    specialization: String,
    department: String,
    hospitalId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    licenseNumber: String,
    experience: Number,
  },
  { timestamps: true }
);

export default mongoose.model('DoctorProfile', doctorProfileSchema);
