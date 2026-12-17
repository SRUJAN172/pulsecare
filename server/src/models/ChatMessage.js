import mongoose from 'mongoose';

const chatMessageSchema = new mongoose.Schema(
  {
    patientId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    role: { type: String, enum: ['user', 'assistant'], required: true },
    content: String,
    channel: { type: String, default: 'app' },
    aiGenerated: Boolean,
    safetyFlag: { type: Boolean, default: false },
  },
  { timestamps: true }
);

chatMessageSchema.index({ patientId: 1, createdAt: 1 });

export default mongoose.model('ChatMessage', chatMessageSchema);
