import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import express from 'express';
import cors from 'cors';
import morgan from 'morgan';
import cron from 'node-cron';
import { env } from './config/env.js';
import { connectDB } from './config/db.js';
import { User } from './models/index.js';
import { tick } from './services/reminderEngine.js';
import { tickAppointments } from './services/appointmentService.js';
import { aiStatus } from './services/ai/aiService.js';
import { channelStatus } from './services/channels/index.js';
import { seedDatabase } from './seed/seed.js';
import { notFound, errorHandler } from './middleware/error.js';
import authRoutes from './routes/auth.js';
import commonRoutes from './routes/common.js';
import patientRoutes from './routes/patient.js';
import doctorRoutes from './routes/doctor.js';
import hospitalRoutes from './routes/hospital.js';
import caregiverRoutes from './routes/caregiver.js';
import aiRoutes from './routes/ai.js';
import channelRoutes from './routes/channels.js';
import demoRoutes from './routes/demo.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();

app.use(cors({ origin: [env.clientUrl, 'http://localhost:5173', 'http://127.0.0.1:5173'], credentials: true }));
app.use(express.json({ limit: '2mb' }));
app.use(morgan('dev', { skip: (req) => req.path === '/api/health' }));

app.get('/api/health', (req, res) => res.json({ status: 'ok', time: new Date(), ai: aiStatus(), channel: channelStatus(), demoMode: env.demoMode }));
app.use('/api/auth', authRoutes);
app.use('/api', commonRoutes);
app.use('/api/patient', patientRoutes);
app.use('/api/doctor', doctorRoutes);
app.use('/api/hospital', hospitalRoutes);
app.use('/api/caregiver', caregiverRoutes);
app.use('/api/ai', aiRoutes);
app.use('/api/channels', channelRoutes);
if (env.demoMode) app.use('/api/demo', demoRoutes);
app.use('/api', notFound);

// Production: serve the built React app from the same port
const dist = path.resolve(__dirname, '../../client/dist');
if (fs.existsSync(dist)) {
  app.use(express.static(dist));
  app.get(/^(?!\/api).*/, (req, res) => res.sendFile(path.join(dist, 'index.html')));
}
app.use(errorHandler);

async function start() {
  try {
    await connectDB();
  } catch (err) {
    console.error(`\n[db] Could not connect to MongoDB at ${env.mongoUri}\n     ${err.message}\n     Start MongoDB, set MONGODB_URI in server/.env, or run "npm run dev:memory" to use a built-in database.\n`);
    process.exit(1);
  }
  if ((await User.countDocuments()) === 0) {
    console.log('[seed] Empty database detected — loading demo data...');
    await seedDatabase();
  }
  app.listen(env.port, () => {
    const ai = aiStatus();
    console.log(`\n  PulseCare API   http://localhost:${env.port}/api/health`);
    console.log(`  AI              ${ai.enabled ? `Gemini (${ai.model})` : 'deterministic fallback (set AI_API_KEY to enable Gemini)'}`);
    console.log(`  WhatsApp/SMS    ${channelStatus().provider === 'twilio' ? 'Twilio' : 'built-in phone simulator'}`);
    console.log(`  Engine          every minute (${env.engineCron})\n`);
  });
  const runEngines = async () => { await tick(new Date()); await tickAppointments(new Date()); };
  cron.schedule(env.engineCron, runEngines);
  setTimeout(runEngines, 2000);
}

start();
