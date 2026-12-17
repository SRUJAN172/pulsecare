import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../../.env'), quiet: true });

export const env = {
  port: Number(process.env.PORT || 5000),
  clientUrl: process.env.CLIENT_URL || 'http://localhost:5173',
  jwtSecret: process.env.JWT_SECRET || 'pulsecare_dev_secret',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',
  mongoUri: process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/pulsecare',
  useMemoryDb: process.argv.includes('--memory') || process.env.USE_MEMORY_DB === 'true',
  ai: {
    provider: (process.env.AI_PROVIDER || 'gemini').toLowerCase(),
    apiKey: process.env.AI_API_KEY || '',
    model: process.env.AI_MODEL || 'gemini-flash-latest',
    timeoutMs: Number(process.env.AI_TIMEOUT_MS || 15000),
  },
  twilio: {
    sid: process.env.TWILIO_ACCOUNT_SID || '',
    token: process.env.TWILIO_AUTH_TOKEN || '',
    whatsappFrom: process.env.TWILIO_WHATSAPP_FROM || '',
    smsFrom: process.env.TWILIO_SMS_FROM || '',
    webhookUrl: process.env.TWILIO_WEBHOOK_URL || '',
  },
  engineCron: process.env.ENGINE_CRON || '*/1 * * * *',
  demoMode: (process.env.DEMO_MODE || 'true') === 'true',
};

export const aiEnabled = () => env.ai.provider === 'gemini' && !!env.ai.apiKey;
export const twilioEnabled = () => !!(env.twilio.sid && env.twilio.token);
