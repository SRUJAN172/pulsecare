import mongoose from 'mongoose';

// Transparency log: exactly what (de-identified) text left the server for the AI model.
const llmAuditLogSchema = new mongoose.Schema(
  {
    patientId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    feature: String,
    provider: String,
    model: String,
    redactedPrompt: String,
    redactions: mongoose.Schema.Types.Mixed,
    success: Boolean,
    usedFallback: Boolean,
    error: String,
  },
  { timestamps: true }
);

llmAuditLogSchema.index({ patientId: 1, createdAt: -1 });

export default mongoose.model('LLMAuditLog', llmAuditLogSchema);
