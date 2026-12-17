import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../../.env'), quiet: true });

const mode = process.env.NODE_ENV || 'development';
const production = mode === 'production';

export function validateRuntimeConfig(config, { isProduction = false, hasExplicitMongoUri = true } = {}) {
  if (!Number.isInteger(config.port) || config.port < 1 || config.port > 65535) {
    throw new Error('PORT must be an integer between 1 and 65535.');
  }
  if (!Number.isInteger(config.mongo.maxPoolSize) || config.mongo.maxPoolSize < 1 ||
      !Number.isInteger(config.mongo.minPoolSize) || config.mongo.minPoolSize < 0 ||
      config.mongo.minPoolSize > config.mongo.maxPoolSize) {
    throw new Error('MongoDB pool sizes are invalid.');
  }
  if (!Number.isInteger(config.trustProxyHops) || config.trustProxyHops < 0) {
    throw new Error('TRUST_PROXY_HOPS must be a non-negative integer.');
  }
  if (isProduction) {
    if (config.jwtSecret.length < 32) throw new Error('Production requires a JWT_SECRET with at least 32 characters.');
    if (config.demoMode) throw new Error('DEMO_MODE must be false in production.');
    if (config.useMemoryDb) throw new Error('USE_MEMORY_DB is only supported outside production.');
    if (!hasExplicitMongoUri) throw new Error('Production requires an explicit MONGODB_URI.');
  }
  return config;
}

const runtimeConfig = {
  mode,
  production,
  port: Number(process.env.PORT || 5000),
  clientUrl: process.env.CLIENT_URL || 'http://localhost:5173',
  trustProxyHops: Number(process.env.TRUST_PROXY_HOPS || 0),
  jwtSecret: process.env.JWT_SECRET || (production ? '' : 'pulsecare_dev_secret'),
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',
  mongoUri: process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/pulsecare',
  mongo: {
    maxPoolSize: Number(process.env.MONGO_MAX_POOL_SIZE || 20),
    minPoolSize: Number(process.env.MONGO_MIN_POOL_SIZE || 1),
    serverSelectionTimeoutMS: Number(process.env.MONGO_SERVER_SELECTION_TIMEOUT_MS || 6000),
  },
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
  demoMode: process.env.DEMO_MODE === undefined ? !production : process.env.DEMO_MODE === 'true',
  shutdownTimeoutMS: Number(process.env.SHUTDOWN_TIMEOUT_MS || 10000),
};

export const env = validateRuntimeConfig(runtimeConfig, {
  isProduction: production,
  hasExplicitMongoUri: Boolean(process.env.MONGODB_URI),
});

export const aiEnabled = () => env.ai.provider === 'gemini' && !!env.ai.apiKey;
export const twilioEnabled = () => !!(env.twilio.sid && env.twilio.token);
