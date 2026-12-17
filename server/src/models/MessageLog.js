import mongoose from 'mongoose';

// Every WhatsApp/SMS message in or out — real (Twilio) or simulated.
const messageLogSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    patientId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    direction: { type: String, enum: ['outbound', 'inbound'], required: true },
    channel: { type: String, enum: ['whatsapp', 'sms'], required: true },
    phone: String,
    body: String,
    provider: { type: String, enum: ['twilio', 'simulator'], default: 'simulator' },
    status: { type: String, default: 'sent' },
    providerSid: String,
    error: String,
    reminderId: { type: mongoose.Schema.Types.ObjectId, ref: 'Reminder' },
  },
  { timestamps: true }
);

messageLogSchema.index({ phone: 1, createdAt: 1 });

export default mongoose.model('MessageLog', messageLogSchema);
