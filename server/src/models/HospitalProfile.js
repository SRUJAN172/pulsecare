import mongoose from 'mongoose';

const hospitalProfileSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
    hospitalName: String,
    address: String,
    contactNumber: String,
    departments: [String],
  },
  { timestamps: true }
);

export default mongoose.model('HospitalProfile', hospitalProfileSchema);
