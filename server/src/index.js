import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { randomUUID } from 'node:crypto';
import mongoose from 'mongoose';
import express from 'express';
import cors from 'cors';
import morgan from 'morgan';
import cron from 'node-cron';
import { env } from './config/env.js';
import { connectDB, disconnectDB } from './config/db.js';
import { User } from './models/index.js';
import { tick } from './services/reminderEngine.js';
import { tickAppointments } from './services/appointmentService.js';
import { withSchedulerLease } from './services/schedulerLease.js';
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
app.disable('x-powered-by');
if (env.trustProxyHops > 0) app.set('trust proxy', env.trustProxyHops);

const allowedOrigins = [env.clientUrl];
if (!env.production) allowedOrigins.push('http://localhost:5173', 'http://127.0.0.1:5173');

app.use((req, res, next) => {
  req.id = randomUUID();
  res.setHeader('X-Request-Id', req.id);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  next();
});
app.use(cors({ origin: allowedOrigins, credentials: true }));
app.use(express.json({ limit: '2mb' }));
// Do not log URLs or request bodies: either can contain identifiers or health information.
morgan.token('request-id', (req) => req.id);
app.use(morgan(':request-id :method :status :response-time ms', { skip: (req) => req.path === '/api/health' }));

app.get('/api/health', (req, res) => res.json({ status: 'ok', time: new Date().toISOString() }));
app.get('/api/readyz', (req, res) => {
  const ready = mongoose.connection.readyState === 1;
  res.status(ready ? 200 : 503).json({ status: ready ? 'ready' : 'not_ready' });
});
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

let server;
let scheduler;
let shuttingDown = false;

async function runScheduledWork() {
  const result = await withSchedulerLease(async () => {
    await tick(new Date());
    await tickAppointments(new Date());
  });
  if (result.acquired && result.leaseLost) console.error('[scheduler] Lease was lost during a scheduled cycle.');
}

async function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`[server] Received ${signal}; stopping gracefully.`);
  scheduler?.stop();
  const timeout = setTimeout(() => {
    console.error('[server] Shutdown deadline exceeded.');
    process.exit(1);
  }, env.shutdownTimeoutMS);
  timeout.unref?.();
  try {
    if (server) await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    await disconnectDB();
    clearTimeout(timeout);
  } catch (error) {
    console.error('[server] Graceful shutdown failed:', error.message);
    process.exitCode = 1;
  }
}

async function start() {
  await connectDB();
  if (env.demoMode && (await User.countDocuments()) === 0) {
    console.log('[seed] Demo database is empty — loading sample data...');
    await seedDatabase();
  }
  server = app.listen(env.port, () => {
    console.log(`[server] PulseCare listening on port ${env.port} (${env.mode})`);
  });
  scheduler = cron.schedule(env.engineCron, () => {
    runScheduledWork().catch((error) => console.error('[scheduler] Cycle failed:', error.message));
  });
  const initialRun = setTimeout(() => {
    runScheduledWork().catch((error) => console.error('[scheduler] Initial cycle failed:', error.message));
  }, 2000);
  initialRun.unref?.();
  process.once('SIGTERM', () => shutdown('SIGTERM'));
  process.once('SIGINT', () => shutdown('SIGINT'));
}

start().catch((error) => {
  console.error('[server] Startup failed:', error.message);
  process.exitCode = 1;
});

export { app };
