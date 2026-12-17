import mongoose from 'mongoose';

const appointmentSchema = new mongoose.Schema(
  {
    patientId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    doctorId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    hospitalId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    date: { type: Date, required: true },
    type: { type: String, enum: ['consultation', 'follow_up', 'lab_test', 'procedure'], default: 'consultation' },
    purpose: String,
    notes: String,
    // What the patient must do before coming — drives the context-aware reminders
    preparation: {
      fastingHours: { type: Number, default: 0 },
      documents: [String],
      instructions: { type: String, default: '' },
    },
    status: { type: String, enum: ['scheduled', 'completed', 'missed', 'cancelled'], default: 'scheduled' },
    bookedBy: { type: String, enum: ['patient', 'doctor'], default: 'doctor' },
    confirmedAt: Date,
    remindersSent: [{ kind: String, at: { type: Date, default: Date.now }, channels: [String], text: String }],
  },
  { timestamps: true }
);

appointmentSchema.index({ doctorId: 1, date: 1 });
appointmentSchema.index({ status: 1, date: 1 });

export default mongoose.model('Appointment', appointmentSchema);