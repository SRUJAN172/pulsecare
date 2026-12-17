import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    password: { type: String, required: true, select: false },
    role: { type: String, enum: ['patient', 'doctor', 'hospital', 'caregiver'], required: true },
    phone: { type: String, default: '' },
  },
  { timestamps: true }
);

userSchema.pre('save', async function hash() {
  if (this.isModified('password')) this.password = await bcrypt.hash(this.password, 10);
});

userSchema.methods.checkPassword = function check(plain) {
  return bcrypt.compare(plain, this.password);
};

export default mongoose.model('User', userSchema);
