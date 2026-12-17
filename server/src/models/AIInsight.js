import mongoose from 'mongoose';

const aiInsightSchema = new mongoose.Schema(
  {
    patientId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    type: { type: String, enum: ['adherence_summary', 'previsit_summary', 'escalation_summary'], required: true },
    content: String,
    suggestions: [String],
    data: mongoose.Schema.Types.Mixed,
    aiGenerated: Boolean,
  },
  { timestamps: true }
);

aiInsightSchema.index({ patientId: 1, type: 1, createdAt: -1 });

export default mongoose.model('AIInsight', aiInsightSchema);
